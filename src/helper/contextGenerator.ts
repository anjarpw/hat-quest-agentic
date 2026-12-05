import * as z from "zod";
import type { Config, ControlState, ControlTool, Memo, Quest, Tool } from "../models/index.js";
import { generateAddMemo, generateChangeHat, generateMarkQuestAsCompleted } from "./controlFlow.js";

/**
 * Builds the context given to the LLM before each step:
 * 1. the hat it is wearing (and its baseline context)
 * 2. the other hats it can switch to
 * 3. the quests still open: which can be marked as completed now, and which are still blocked
 * 4. the memos addressed to this hat
 * 5. the schema of the state (a JSON Schema; left out when empty), so the state shown to the LLM can be read
 */
export async function generateContextByDefault(controlState: ControlState<any>, schemaObject: object): Promise<string> {
    const config = controlState.configRef
    const currentHat = config.hats[controlState.currentHat]
    const sections: string[] = []

    // explain about the current hat
    if (currentHat) {
        const hatLines = [`## Current hat: ${currentHat.name}`, currentHat.description]
        const baselineContext = await currentHat.getBaselineContext(controlState.state)
        if (baselineContext) hatLines.push("", baselineContext)
        sections.push(hatLines.join("\n"))
    } else {
        sections.push(`## Current hat: ${controlState.currentHat} (unknown, change to one of the hats below)`)
    }

    // explain about the other hats
    const otherHats = Object.values(config.hats).filter(h => h.name !== controlState.currentHat)
    if (otherHats.length > 0) {
        sections.push([
            `## Other hats (switch by calling the CF_changeHat tool with its hatName param set to one of these names)`,
            ...otherHats.map(h => `- ${h.name}: ${h.description}`),
        ].join("\n"))
    }

    // explain about unfulfilled quests
    const isCompleted = (questName: string) => isQuestCompleted(controlState, questName)
    const unfulfilledQuests = Object.values(config.quests).filter(q => !isCompleted(q.name))

    if (unfulfilledQuests.length === 0) {
        sections.push("## Quests\nAll quests are completed.")
    } else {
        // for each, tell whether its flag can be set now, or which quests block it
        const ready = unfulfilledQuests.filter(q => q.requiredQuestNames.every(isCompleted))
        const blocked = unfulfilledQuests.filter(q => !ready.includes(q))

        const questLines = [
            "## Open quests",
            "All quests must be completed: the task is not finished until every quest below is completed, so do not stop or give a final answer before then.",
        ]
        if (ready.length > 0) {
            questLines.push("", "Ready: work on these now. Mark a quest with CF_markQuestAsCompleted once its definition of done is met, unless it says it is checked automatically.")
            for (const quest of ready) questLines.push(describeQuest(quest))
        }
        if (blocked.length > 0) {
            questLines.push("", "Blocked: cannot be completed until their required quests are.")
            for (const quest of blocked) {
                const waitingFor = quest.requiredQuestNames.filter(q => !isCompleted(q))
                questLines.push(`${describeQuest(quest)}\n  waiting for: ${waitingFor.join(", ")}`)
            }
        }
        sections.push(questLines.join("\n"))
    }

    // explain about the memos left for this hat
    const memos = controlState.memos.filter(m => isMemoForHat(m, controlState.currentHat))
    if (memos.length > 0) {
        sections.push([
            "## Memos (add with CF_addMemo)",
            ...memos.map(m => `- ${m.tags.length > 0 ? `[${m.tags.join(", ")}] ` : ""}${m.message}`),
        ].join("\n"))
    }

    // explain the shape of the state
    if (Object.keys(schemaObject).length > 0) {
        sections.push([
            "## State schema",
            "The JSON Schema of the state: what each field means and which values it takes. Read the state with it; only tools change the state.",
            "```json\n" + JSON.stringify(schemaObject, null, 2) + "\n```",
        ].join("\n"))
    }

    sections.push("## How to act\nAct only through tool calls. Writing a tool name and its params in your reply text does nothing: make the actual tool call.")

    return sections.join("\n\n")
}

/**
 * Whether a quest is completed:
 * - a quest not in the config has nothing left to do, so it counts as completed
 * - a quest with isDone is completed by the state itself
 * - the others by CF_markQuestAsCompleted
 */
export function isQuestCompleted<S>(controlState: Readonly<ControlState<S>>, questName: string): boolean {
    const quest = controlState.configRef.quests[questName]
    if (!quest) return true
    if (quest.isDone) return quest.isDone(controlState.state)
    return controlState.questsInCheck[questName] === true
}

function describeQuest(quest: Quest<any>): string {
    const lines = [`- ${quest.name}: ${quest.description}`]
    if (quest.definitionOfDone.length > 0) {
        lines.push("  definition of done:", ...quest.definitionOfDone.map(d => `    - ${d}`))
    }
    if (quest.suggestedHatNames.length > 0) {
        lines.push(`  suggested hats: ${quest.suggestedHatNames.join(", ")}`)
    }
    if (quest.isDone) {
        lines.push("  checked automatically from the state: do not mark it yourself")
    }else{
        lines.push(`  when done, call the CF_markQuestAsCompleted tool with its questName param set to "${quest.name}"`)

    }
    return lines.join("\n")
}

/** A memo without hatNames is for every hat. */
function isMemoForHat(memo: Memo, hatName: string): boolean {
    return !memo.hatNames || memo.hatNames.length === 0 || memo.hatNames.includes(hatName)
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
export function getFlowControlToolsWithZodSchema(): ControlTool<any>[] {
    const changeHatSchema = z.object({
        hatName: z.string().describe("Name of the hat to wear next"),
    })
    const addMemoSchema = z.object({
        tags: z.array(z.string()).describe("Short labels to filter the memo by, e.g. finding, decision, handover"),
        message: z.string().describe("The note itself"),
        hatNames: z.array(z.string()).optional()
            .describe("Hats the memo is for; leave out to address every hat"),
    })
    const markQuestAsCompletedSchema = z.object({
        questName: z.string().describe("Name of the quest whose definition of done is met"),
    })

    return [
        generateChangeHat(changeHatSchema),
        generateAddMemo(addMemoSchema),
        generateMarkQuestAsCompleted(markQuestAsCompletedSchema),
    ]
}