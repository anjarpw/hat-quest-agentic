// create control flow tool

import type { Config, Memo, ControlState, ControlTool } from "../models/index.js"


const CONTROL_FLOW = "CF_"

type ChangeHatParams = {hatName: string}
export function generateChangeHat(paramsSchema: object): ControlTool<ChangeHatParams> {
    return {
        name: CONTROL_FLOW + "changeHat",
        description:
            "Switch to another hat. Use it when the next step needs a role, tools or model that the current hat lacks. hatName must be one of the configured hat names.",
        paramsSchema: paramsSchema,
        invoke: async function (params: ChangeHatParams, prevState: Readonly<ControlState<any>>): Promise<ControlState<any>> {
            const hasHatName = Object.hasOwn(prevState.configRef.hats, params.hatName)
            if (!hasHatName) {
                return prevState
            }
            if (!hasHatName) {
                return {
                    ...prevState,
                    memos: [...prevState.memos, {
                        tags: ["system"],
                        message: `Failed to change hat to ${params.hatName}, it's unknown.`
                    }]
                }
            }            
            return {
                ...prevState,
                currentHat: params.hatName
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

export function generateMarkQuestAsCompleted(paramsSchema: object): ControlTool<MarkQuestAsCompletedParams> {
    return {
        name: CONTROL_FLOW + "markQuestAsCompleted",
        description:
            "Mark a quest as completed once every item of its definition of done is met. questName must be one of the configured quest names.",
        paramsSchema: paramsSchema,
        invoke: async function (params: MarkQuestAsCompletedParams, prevState: Readonly<ControlState<any>>): Promise<ControlState<any>> {
            const quest = prevState.configRef.quests[params.questName]            
            if (!quest) {
                return {
                    ...prevState,
                    memos: [...prevState.memos, {
                        tags: ["system"],
                        message: `Failed to mark the quest: ${params.questName} to complete, it's unknown. Known quests: ${Object.keys(prevState.configRef.quests).join(", ")}.`
                    }]
                }
            }
            if (!quest.setDone) {
                return {
                    ...prevState,
                    memos: [...prevState.memos, {
                        tags: ["system"],
                        message: `Failed to mark the quest: ${params.questName} to complete, it is checked automatically from the state: work on its definition of done instead`
                    }]
                }
            }
            const state = quest.setDone(prevState.state)
            if (!quest.isDone(state)) {
                return {
                    ...prevState,
                    memos: [...prevState.memos, {
                        tags: ["system"],
                        message: `Failed to mark the quest: ${params.questName} to complete, the state still does not meet it. Re-read its definition of done and do the missing work first` +
                            (quest.suggestedHatNames.length && !quest.suggestedHatNames.includes(prevState.currentHat)
                                ? `; it is meant for the ${quest.suggestedHatNames.join(", ")} hat: switch with CF_changeHat.`
                                : ".")
                    }]
                }
            }
            return { ...prevState, state }
        }
    }
}

