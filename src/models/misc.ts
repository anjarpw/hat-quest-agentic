export type Hat<S = any> = {
  name: string;                               // hat name, unique
  description: string;                        // shown to the LLM so it knows when to wear it
  llmModelName: string;                          // model name identifier
  getBaselineContext: (state: Readonly<S>) => Promise<string>;  // loaded in step 2.3, rebuilt each step from the current state
  toolNames: string[];                        // names of registered tools
};

export type Quest<S> = {
  name: string;                             // quest name, unique
  description: string;                      // the goal
  requiredQuestNames: string[];             // prerequisite quests
  suggestedHatNames: string[];              // not compulsory
  definitionOfDone: string[];               // read by the LLM
  isDone: (state: Readonly<S>) => boolean;  // whether the state meets the quest: the only source of completion
  setDone?: (state: Readonly<S>) => S;      // optional: lets the agent mark it with CF_markQuestAsCompleted; without it the quest is checked automatically
};
