// Parts every Runner needs, whatever drives its loop: running the tool calls of a reply, and diffing the control state.

import * as z from "zod";
import type {
    BaseControlState,
    Config,
    ControlState,
    ControlTool,
    PostCheckParams,
    Tool,
    ToolResult,
} from "../models/index.js";
import { getExposedTools, getFlowControlToolsWithZodSchema } from "./contextGenerator.js";
import type { FlowChangeUpdate } from "../adapter/contract.js";

export type Step<S> = { next: ControlState<S>; message: string };

/** A CF_ tool; it reports what it changed, or the system memos it left when it refused. */
export async function runControlTool<S>(tool: ControlTool<any>, args: unknown, cs: ControlState<S>): Promise<Step<S>> {
    // The model may leave out or misname a param (e.g. no questName): tell it, rather than run the tool on undefined.
    const parsed = (tool.paramsSchema as z.ZodType).safeParse(args);
    if (!parsed.success) {
        const expected = JSON.stringify(z.toJSONSchema(tool.paramsSchema as z.ZodType));
        return {
            next: cs,
            message: `Invalid params for ${tool.name}, got ${JSON.stringify(args)}:\n${z.prettifyError(parsed.error)}\nCall it again with params matching this schema: ${expected}`,
        };
    }
    const next = (await tool.invoke(parsed.data, cs)) as ControlState<S>;
    const failures = next.memos.filter((m) => !cs.memos.includes(m) && m.tags.includes("system"));
    if (failures.length > 0) return { next, message: failures.map((m) => m.message).join("\n") };
    if (next.currentHat !== cs.currentHat) return { next, message: `Now wearing the ${next.currentHat} hat.` };
    if (next === cs || next.currentHat === cs.currentHat && next.memos === cs.memos && next.state === cs.state) {
        return { next, message: "Nothing changed." };
    }
    return { next, message: "Done." };
}

/**
 * A domain tool: it must be exposed to the current hat, pass its preChecks, then its result is merged
 * and its postChecks run; a postCheck rejection rolls the state back. Every invocation is recorded.
 */
export async function runDomainTool<S>(name: string, args: any, cs: ControlState<S>): Promise<Step<S>> {
    const tool: Tool<any, S> | undefined = getExposedTools(cs.currentHat, cs.configRef as Config<S>).find((t) => t.name === name);
    if (!tool) {
        const allowed = [
            ...getExposedTools(cs.currentHat, cs.configRef as Config<S>).map((t) => t.name),
            ...getFlowControlToolsWithZodSchema().map((t) => t.name),
        ];
        const owners = Object.entries(cs.configRef.hats).filter(([, h]) => h.toolNames.includes(name)).map(([hatName]) => hatName);
        const hint = owners.length
            ? ` ${name} belongs to the ${owners.join(", ")} hat: switch to it with CF_changeHat first.`
            : ` ${name} does not exist.`;
        return { next: cs, message: `Tool ${name} is not available to the ${cs.currentHat} hat.${hint} Call only: ${allowed.join(", ")}.` };
    }

    // The model may leave out a required param (e.g. itemName): tell it, rather than let the tool crash on undefined.
    const missing = missingRequiredParams(tool.paramsSchema, args);
    if (missing.length > 0) {
        return {
            next: cs,
            message: `Invalid params for ${name}, got ${JSON.stringify(args)}: missing ${missing.join(", ")}.\nCall it again with params matching this schema: ${JSON.stringify(tool.paramsSchema)}`,
        };
    }

    for (const check of tool.preChecks ?? []) {
        const verdict = await check({ toolName: name, params: args, state: cs.state, hatName: cs.currentHat });
        if (verdict.verdict === "reject") return { next: cs, message: `Rejected: ${verdict.reason}` };
        if (verdict.verdict === "ask") return { next: cs, message: `Not run, needs confirmation: ${verdict.question}` };
    }

    let result: ToolResult<S>;
    try {
        result = await tool.invoke(args, cs.state);
    } catch (err) {
        result = { status: "failed", reason: err instanceof Error ? err.message : String(err) };
    }
    const stateBefore = cs.state;
    const stateAfter = mergeResult(stateBefore, result);
    const record: PostCheckParams<any, S> = { toolName: name, params: args, hatName: cs.currentHat, stateBefore, stateAfter, result };

    let message = result.status === "failed" ? `Failed: ${result.reason}` : "Success.";
    let state = stateAfter;
    for (const check of tool.postChecks ?? []) {
        const verdict = await check(record);
        if (verdict.verdict === "reject") {
            state = stateBefore;
            message = `Rolled back: ${verdict.reason}`;
            break;
        }
        if (verdict.verdict === "ask") message += `\nNeeds a look: ${verdict.question}`;
    }

    return { next: { ...cs, state, invocationHistory: [...cs.invocationHistory, record] }, message };
}

function mergeResult<S>(prev: S, result: ToolResult<S>): S {
    switch (result.status) {
        case "failed": return prev;
        case "success:replace": return result.value;
        case "success:patch": return { ...prev, ...result.value };
        case "success:update": return { ...prev, ...result.apply(prev) };
    }
}

/** The names in a JSON Schema's `required` list that args leaves out (null or undefined counts as left out). */
function missingRequiredParams(schema: object, args: unknown): string[] {
    const required = (schema as { required?: unknown }).required;
    if (!Array.isArray(required)) return [];
    const given = (args ?? {}) as Record<string, unknown>;
    return required.filter((key): key is string => typeof key === "string" && given[key] == null);
}

/** The change one update makes to the control state, and the control state after it. */
export function diffControlState<S>(
    current: BaseControlState<S>,
    update: Partial<BaseControlState<S>>,
): { change: FlowChangeUpdate<S>; next: BaseControlState<S> } {
    const change: FlowChangeUpdate<S> = {};
    const next = { ...current };

    if (update.state !== undefined && update.state !== current.state) {
        change.state = { type: "before-after", before: current.state, after: update.state };
        next.state = update.state;
    }
    if (update.currentHat !== undefined && update.currentHat !== current.currentHat) {
        change.currentHat = { type: "before-after", before: current.currentHat, after: update.currentHat };
        next.currentHat = update.currentHat;
    }
    if (update.memos !== undefined && update.memos !== current.memos) {
        const takenOut = current.memos.filter((m) => !update.memos!.includes(m));
        const takenIn = update.memos.filter((m) => !current.memos.includes(m));
        if (takenOut.length > 0 || takenIn.length > 0) change.memos = { type: "array-in-out", takenOut, takenIn };
        next.memos = update.memos;
    }
    return { change, next };
}
