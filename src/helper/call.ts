import type { AgentConfig } from "../model.js";
import { checkControlFlow, createControlFlowSpecs } from "./controlFlow.js";
import { errorText } from "./error.js";

/** The tool calls in one model reply (e.g. the fields of a LangChain AI message). */
export interface ToolCallReply {
    tool_calls?: Array<{ id?: string; name: string; args: unknown }>;
    /** Calls the provider could not parse at all. */
    invalid_tool_calls?: Array<{ id?: string; name?: string; error?: string }>;
}

/** A call after checking: business tool args are parsed by the tool's schema; `error` is set when it must not run. */
export interface CheckedCall {
    id: string;
    name: string;
    args: unknown;
    error?: string;
}

/**
 * Step 3.2: validates the calls the model picked.
 * - control flow tools: checked by `checkControlFlow`
 * - business tools: must be in `activeTools` (given by the worn hats), and their args must parse
 * - changeHats must be called alone
 * - malformed calls come back with an error
 */
export function checkCallsEligibility<S>(
    config: Pick<AgentConfig<S>, "hats" | "quests" | "tools">,
    activeTools: readonly string[],
    reply: ToolCallReply,
): CheckedCall[] {
    const controlFlowNames = new Set(createControlFlowSpecs(config).map((s) => s.name));
    const checked: CheckedCall[] = (reply.tool_calls ?? []).map((tc, i) => {
        const call: CheckedCall = { id: tc.id ?? `call_${i}`, name: tc.name, args: tc.args };
        if (controlFlowNames.has(tc.name)) {
            const error = checkControlFlow(config, tc.name, tc.args);
            return error ? { ...call, error } : call;
        }
        if (!activeTools.includes(tc.name)) {
            const error = Object.hasOwn(config.tools, tc.name) ? `Tool ${tc.name} is not available with the hats you wear` : `Unknown tool: ${tc.name}`;
            return { ...call, error };
        }
        try {
            return { ...call, args: config.tools[tc.name]!.schema.parse(tc.args) };
        } catch (err) {
            return { ...call, error: `Invalid arguments: ${errorText(err)}` };
        }
    });

    if (checked.length > 1) {
        for (const c of checked) if (c.name === "changeHats" && !c.error) c.error = "changeHats must be called alone";
    }

    (reply.invalid_tool_calls ?? []).forEach((tc, i) => {
        checked.push({ id: tc.id ?? `invalid_${i}`, name: tc.name ?? "unknown", args: undefined, error: `Malformed call: ${tc.error ?? "could not parse arguments"}` });
    });
    return checked;
}
