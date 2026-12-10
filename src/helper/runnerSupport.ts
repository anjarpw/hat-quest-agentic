// Parts every Runner needs, whatever drives its loop: running the tool calls of a reply, and diffing the control state.

import * as z from "zod";
import type {
    Config,
    ControlState,
    ControlTool,
    PostCheckParams,
    Tool,
    ToolResult,
} from "../models/index.js";
import { getExposedTools, getFlowControlToolsWithZodSchema } from "./contextGenerator.js";
import { MEMO_ROLE } from "./controlFlow.js";
import { applyResult } from "./applyResult.js";
import type { FlowChangeUpdate } from "../adapter/contract.js";

export type Step<S> = { next: ControlState<S>; message: string };

/**
 * A CF_ tool; it reports what it changed, or the system memos it left when it refused.
 * Those system memos are the reply to the model, so they are not kept in the returned history.
 */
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
    const added = next.historicalMessages.filter((m) => !cs.historicalMessages.includes(m));
    const failures = added.filter((m) => m.role === MEMO_ROLE && (m.content?.tags ?? []).includes("system"));
    if (failures.length > 0) {
        return {
            next: { ...next, historicalMessages: next.historicalMessages.filter((m) => !failures.includes(m)) },
            message: failures.map((m) => m.content.message).join("\n"),
        };
    }
    if (next.currenthat !== cs.currenthat) return { next, message: `Now wearing the ${next.currenthat} hat.` };
    if (next.historicalMessages === cs.historicalMessages && next.state === cs.state) return { next, message: "No changes in other state properties." };
    return { next, message: "Done." };
}

/**
 * A domain tool: it must be exposed to the current hat, pass its preChecks, then its result is merged
 * and its postChecks run; a postCheck rejection rolls the state back.
 */
export async function runDomainTool<S>(name: string, args: any, cs: ControlState<S>, config: Config<S>): Promise<Step<S>> {
    const hat = cs.currenthat;
    const exposed: Tool<any, S>[] = getExposedTools(hat, config);
    const tool = exposed.find((t) => t.name === name);
    if (!tool) {
        const allowed = [
            ...exposed.map((t) => t.name),
            ...getFlowControlToolsWithZodSchema(config).map((t) => t.name),
        ];
        const owners = Object.entries(config.hats).filter(([, h]) => h.toolNames.includes(name)).map(([n]) => n);
        const hint = owners.length
            ? ` ${name} belongs to the ${owners.join(", ")} hat: switch to it with CF_changeHat first.`
            : ` ${name} does not exist.`;
        return { next: cs, message: `Tool ${name} is not available to the ${hat} hat.${hint} Call only: ${allowed.join(", ")}.` };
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
        const verdict = await check({ toolName: name, params: args, state: cs.state, hat });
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
    const stateAfter = applyResult(stateBefore, result);
    const record: PostCheckParams<any, S> = { toolName: name, params: args, hat, stateBefore, stateAfter, result };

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

    return { next: { ...cs, state }, message };
}

/** The names in a JSON Schema's `required` list that args leaves out (null or undefined counts as left out). */
function missingRequiredParams(schema: object, args: unknown): string[] {
    const required = (schema as { required?: unknown }).required;
    if (!Array.isArray(required)) return [];
    const given = (args ?? {}) as Record<string, unknown>;
    return required.filter((key): key is string => typeof key === "string" && given[key] == null);
}

/** The change from one control state to the next: its state, its hat, and the memos newly added to the history. */
export function diffControlState<S>(current: Readonly<ControlState<S>>, next: Readonly<ControlState<S>>): FlowChangeUpdate<S> {
    const change: FlowChangeUpdate<S> = {};
    if (next.state !== current.state) {
        change.state = { type: "before-after", before: current.state, after: next.state };
    }
    if (next.currenthat !== current.currenthat) {
        change.currenthat = { type: "before-after", before: current.currenthat, after: next.currenthat };
    }
    if (next.historicalMessages !== current.historicalMessages) {
        const takenOut = current.historicalMessages.filter((m) => !next.historicalMessages.includes(m));
        const takenIn = next.historicalMessages.filter((m) => !current.historicalMessages.includes(m));
        if (takenOut.length > 0 || takenIn.length > 0) change.historicalMessages = { type: "array-in-out", takenOut, takenIn };
    }
    return change;
}
