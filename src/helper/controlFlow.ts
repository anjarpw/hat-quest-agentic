// create control flow tool

import type { Config, Memo, ControlState, ControlTool, AgenticMessage } from "../models/index.js"


const CONTROL_FLOW = "CF_"

/** The role a memo has in the historical messages: it is kept there, but never sent to the LLM as a message of its own. */
export const MEMO_ROLE = "memo"



/** The memos left so far, in the order they were left. */
export function memosOf(controlState: Readonly<ControlState<any>>): Memo[] {
    return controlState.historicalMessages.filter(m => m.role === MEMO_ROLE).map(m => m.content as Memo)
}

/** What a CF_ tool leaves when it refuses: a memo tagged "system", which the runner turns into the tool's reply. */
function refuse(prevState: Readonly<ControlState<any>>, message: string): ControlState<any> {
    return {
        ...prevState,
        memos: [...prevState.memos, { tags: ["system"], message }]
    }
}

type ChangeHatParams = {hat: string}
export function generateChangeHat(paramsSchema: object, config: Config<any>): ControlTool<ChangeHatParams> {
    return {
        name: CONTROL_FLOW + "changeHat",
        description:
            [
                "Switch to another hat. Use it when the next step needs a role, tools or model that the current hat lacks. hatName must be one of the configured hat names.",
                "Available Hats:",
                ...Object.entries(config.hats).map(([hatName, hat]) => `\t${hatName}: ${hat.wearThisIf}`)
            ].join("\n"),
        paramsSchema: paramsSchema,
        invoke: async function (params: ChangeHatParams, prevState: Readonly<ControlState<any>>): Promise<ControlState<any>> {
            if (!Object.hasOwn(config.hats, params.hat)) {
                return refuse(prevState, `Failed to change hat to ${params.hat}, it's unknown. Known hats: ${Object.keys(config.hats).join(", ")}.`)
            }
            return {
                ...prevState,
                currenthat: params.hat
            }
        }
    }
}

export function generateAddMemo(paramsSchema: object): ControlTool<Memo> {
    return {
        name: CONTROL_FLOW + "addMemo",
        description:
            "Leave a memo: a note kept in the run's memory for yourself and later hats. Use it to record findings, decisions or hand-over notes. Tag it so it can be filtered, and set hatNames to address it to particular hats only.",
        paramsSchema: paramsSchema,
        invoke: async function (memo: Memo, prevState: Readonly<ControlState<any>>): Promise<ControlState<any>> {
            return {
                ...prevState,
                memos: [...prevState.memos, memo]
            }
        }
    }
}
type MarkQuestAsCompletedParams = {questName: string}

export function generateMarkQuestAsCompleted(paramsSchema: object, config: Config<any>): ControlTool<MarkQuestAsCompletedParams> {
    return {
        name: CONTROL_FLOW + "markQuestAsCompleted",
        description:
            [
                "Mark a quest as completed once every item of its definition of done is met. questName must be one of the configured quest names.",
                "Available Quests:",
                ...Object.entries(config.quests).map(([questName, quest]) => `${questName}: ${quest.description}`)
            ].join("\n"),
        paramsSchema: paramsSchema,
        invoke: async function (params: MarkQuestAsCompletedParams, prevState: Readonly<ControlState<any>>): Promise<ControlState<any>> {
            const quest = Object.hasOwn(config.quests, params.questName) ? config.quests[params.questName] : undefined
            if (!quest) {
                return refuse(prevState, `Failed to mark the quest: ${params.questName} to complete, it's unknown. Known quests: ${Object.keys(config.quests).join(", ")}.`)
            }
            if (!quest.setDone) {
                return refuse(prevState, `Failed to mark the quest: ${params.questName} to complete, it is checked automatically from the state: work on its definition of done instead`)
            }
            const state = quest.setDone(prevState.state)
            if (!quest.isDone(state)) {
                return refuse(prevState,
                    `Failed to mark the quest: ${params.questName} to complete, the state still does not meet it. Re-read its definition of done and do the missing work first` +
                    (quest.suggestedhats.length && !quest.suggestedhats.includes(prevState.currenthat)
                        ? `; it is meant for the ${quest.suggestedhats.join(", ")} hat: switch with CF_changeHat.`
                        : "."))
            }
            return { ...prevState, state }
        }
    }
}
