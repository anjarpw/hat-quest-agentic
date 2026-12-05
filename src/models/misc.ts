export type Hat = {
  name: string;                               // hat name, unique
  description: string;                        // shown to the LLM so it knows when to wear it
  llmModelName: string;                          // model name identifier
  getBaselineContext: () => Promise<string>;  // loaded in step 2.3
  toolNames: string[];                        // names of registered tools
};

export type Quest<S> = {
  name: string;                             // quest name, unique
  description: string;                      // the goal
  requiredQuestNames: string[];             // prerequisite quests
  suggestedHatNames: string[];              // not compulsory
  definitionOfDone: string[];               // read by the LLM
  isDone?: (state: Readonly<S>) => boolean; // optional, checked by code
};