import * as z from "zod";
import type { AgenticMessage, Config, ControlState, ControlTool, Memo, Quest, Tool } from "../models/index.js";
import { generateAddMemo, generateChangeHat, generateMarkQuestAsCompleted, memosOf } from "./controlFlow.js";


/**
 * Builds the context given to the LLM before each step:
 * 1. the schema of the state (a JSON Schema; left out when empty), first so the state shown to the LLM can be read
 * 2. the hat it is wearing (and its baseline context)
 * 3. the other hats it can switch to
 * 4. the quests still open: which can be marked as completed now, and which are still blocked
 * 5. the memos addressed to this hat
 * 6. the current state
 */
export async function generateContextByDefault<S>(controlState: Readonly<ControlState<S>>, config: Config<S>): Promise<AgenticMessage[]> {
    const { state, currenthat, memos } = controlState
    const messages: AgenticMessage[] = []
    const say = (content: string, role: string) => messages.push({ role, content, hat: currenthat })


    // 2. the hat being worn, with its baseline context
    const hat = config.hats[currenthat]
    if (hat) {
        const baseline = await hat.getBaselineContext(state)
        say([`## You're a ${hat.name}`, hat.wearThisIf, baseline].filter(Boolean).join("\n\n"), 'system')
    } else {
        say(`## You're a: ${currenthat}`, 'system')
    }


    // 4. the quests still open, split into those that can be marked as completed now and those still blocked
    const open = Object.values(config.quests).filter(q => !isQuestCompleted(controlState, config, q.name))
    if (open.length === 0) {
        say("## Quests\nAll quests are completed.", 'user')
    } else {
        const isReady = (q: Quest<S>) => q.requiredQuestNames.every(d => isQuestCompleted(controlState, config, d))
        const ready = open.filter(isReady)
        // const blocked = open.filter(q => !isReady(q))
        const parts = ["## To do:"]
        if (ready.length > 0) parts.push("### Ready", ...ready.map(describeQuest))
        // if (blocked.length > 0) {
        //     parts.push("### Blocked (their dependencies are not completed yet)",
        //         ...blocked.map(q => `${describeQuest(q)}\n  waiting for: ${q.requiredQuestNames.filter(d => !isQuestCompleted(controlState, config, d)).join(", ")}`))
        // }
        say(parts.join("\n"), 'user')
    }

    // 5. the memos addressed to this hat
    const mine = memos.filter(m => isMemoForHat(m, currenthat))
    if (mine.length > 0) {
        say(["## Memos (add one with the CF_addMemo tool)",
            ...mine.map(m => `- [${m.tags.join(", ")}] ${m.message}`)].join("\n"), 'user')
    }
    return messages
}

/**
 * Whether a quest is completed, read from the state through its isDone
 * (CF_markQuestAsCompleted changes the state through setDone, it keeps no flag of its own).
 * A quest not in the config has nothing left to do, so it counts as completed.
 */
export function isQuestCompleted<S>(controlState: Readonly<ControlState<S>>, config: Config<S>, questName: string): boolean {
    const quest = config.quests[questName]
    return !quest || quest.isDone(controlState.state)
}

function describeQuest(quest: Quest<any>): string {
    const lines = [`- ${quest.name}: ${quest.description}`]
    if (quest.definitionOfDone.length > 0) {
        lines.push("  definition of done:", ...quest.definitionOfDone.map(d => `    - ${d}`))
    }
    if (quest.suggestedhats.length > 0) {
        lines.push(`  suggested hats: ${quest.suggestedhats.join(", ")}`)
    }
    if (quest.setDone) {
        lines.push(`  when done, call the CF_markQuestAsCompleted tool with its questName param set to "${quest.name}"`)
    } else {
        lines.push("  checked automatically from the state: do not mark it yourself")
    }
    return lines.join("\n")
}

/** A memo without hats is for every hat. */
function isMemoForHat(memo: Memo, hat: string): boolean {
    return !memo.hats || memo.hats.length === 0 || memo.hats.includes(hat)
}

/** The tools the hat may call, in the order the hat lists them; unknown names are skipped. */
export function getExposedTools<S>(hatName: string, config: Config<S>): Tool<any, S>[] {
    const hat = config.hats[hatName]
    if (!hat) return []
    return hat.toolNames
        .map(name => config.tools[name])
        .filter((tool): tool is Tool<any, S> => tool !== undefined)
}

/** The CF_ control tools, each with a zod schema of its params (LangChain tools accept zod schemas directly). */
export function getFlowControlToolsWithZodSchema(config: Config<any>): ControlTool<any>[] {
    const changeHatSchema = z.object({
        hat: z.string().describe("Name of the hat to wear next"),
    })
    const addMemoSchema = z.object({
        tags: z.array(z.string()).describe("Short labels to filter the memo by, e.g. finding, decision, handover"),
        message: z.string().describe("The note itself"),
        hats: z.array(z.string()).optional()
            .describe("Hats the memo is for; leave out to address every hat"),
    })
    const markQuestAsCompletedSchema = z.object({
        questName: z.string().describe("Name of the quest whose definition of done is met"),
    })

    return [
        generateChangeHat(changeHatSchema, config),
        generateAddMemo(addMemoSchema),
        generateMarkQuestAsCompleted(markQuestAsCompletedSchema, config),
    ]
}