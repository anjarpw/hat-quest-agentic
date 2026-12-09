import type { Config } from "../models/index.js";
import type { Hat, Quest } from "../models/misc.js";
import type { Tool } from "../models/tools.js";

/**
 * A hat plus what the composer needs to wire it in:
 * - recommendedQuestNames: quests this hat suits; the hat is added to their `suggestedhats`
 *
 * The config stays model- and framework-agnostic: the runner decides which model serves which hat.
 */
export type HatComposer<S = any> = Hat<S> & {
    recommendedQuestNames?: string[];
};

export class ConfigComposer<S> {
    private readonly tools = new Map<string, Tool<any, S>>();
    private readonly hats = new Map<string, HatComposer<S>>();
    private readonly quests = new Map<string, Quest<S>>();
    private stateSchema?: object;

    /** Sets the JSON Schema of the state, whose descriptions explain each field to the LLM; it ends up in `Config.stateSchema`. */
    addStateSchema(schema: object): this {
        if (this.stateSchema) throw new Error("The state schema is already set");
        this.stateSchema = schema;
        return this;
    }

    appendTools(tools: Tool<any, S>[]): this {
        for (const tool of tools) {
            if (this.tools.has(tool.name)) throw new Error(`Duplicate tool name: "${tool.name}"`);
            this.tools.set(tool.name, tool);
        }
        return this;
    }

    addHat(hatComposer: HatComposer<S>): this {
        if (this.hats.has(hatComposer.name)) throw new Error(`Duplicate hat name: "${hatComposer.name}"`);
        this.hats.set(hatComposer.name, hatComposer);
        return this;
    }

    addQuest(quest: Quest<S>): this {
        if (this.quests.has(quest.name)) throw new Error(`Duplicate quest name: "${quest.name}"`);
        this.quests.set(quest.name, quest);
        return this;
    }

    /** Validates everything added so far and returns the config; initialhat is the hat worn first. */
    build(initialhat: string, initialState: S): Config<S> {
        if (!this.hats.has(initialhat)) throw new Error(`Unknown initial hat: "${initialhat}"`);

        // hats: check their tools exist, strip composer-only fields
        const hats: Record<string, Hat<S>> = {};
        for (const { recommendedQuestNames, ...hat } of this.hats.values()) {
            for (const toolName of hat.toolNames) {
                if (!this.tools.has(toolName)) throw new Error(`Hat "${hat.name}" uses unknown tool "${toolName}"`);
            }
            hats[hat.name] = { ...hat, toolNames: [...hat.toolNames] };
        }

        // quests: copy, then merge in the hats' recommendations
        const quests = new Map<string, Quest<S>>();
        for (const quest of this.quests.values()) {
            quests.set(quest.name, { ...quest, suggestedhats: [...quest.suggestedhats] });
        }
        for (const hat of this.hats.values()) {
            for (const questName of hat.recommendedQuestNames ?? []) {
                const quest = quests.get(questName);
                if (!quest) throw new Error(`Hat "${hat.name}" recommends unknown quest "${questName}"`);
                if (!quest.suggestedhats.includes(hat.name)) quest.suggestedhats.push(hat.name);
            }
        }

        // quests: check references
        for (const quest of quests.values()) {
            for (const required of quest.requiredQuestNames) {
                if (!quests.has(required)) throw new Error(`Quest "${quest.name}" requires unknown quest "${required}"`);
            }
            for (const hat of quest.suggestedhats) {
                if (!this.hats.has(hat)) throw new Error(`Quest "${quest.name}" suggests unknown hat "${hat}"`);
            }
        }
        assertNoQuestCycle(quests);

        return {
            hats,
            quests: Object.fromEntries(quests),
            initialState,
            initialhat,
            tools: Object.fromEntries(this.tools),
            ...(this.stateSchema ? { stateSchema: this.stateSchema } : {}),
        };
    }
}

function assertNoQuestCycle<S>(quests: Map<string, Quest<S>>): void {
    const done = new Set<string>();
    const visiting = new Set<string>();
    const visit = (name: string, path: string[]) => {
        if (done.has(name)) return;
        if (visiting.has(name)) throw new Error(`Quest dependency cycle: ${[...path, name].join(" -> ")}`);
        visiting.add(name);
        for (const required of quests.get(name)?.requiredQuestNames ?? []) visit(required, [...path, name]);
        visiting.delete(name);
        done.add(name);
    };
    for (const name of quests.keys()) visit(name, []);
}

// ---------------------------------------------------------------- sample

type SampleState = {
    draft: string;
    reviewNotes: string[];
    approved: boolean;
};

const initialState: SampleState = { draft: "", reviewNotes: [], approved: false };

const tools: Tool<any, SampleState>[] = [
    {
        name: "writeDraft",
        description: "Replace the current draft with new text",
        paramsSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
        invoke: async (params: { text: string }) => ({ status: "success:patch", value: { draft: params.text } }),
    },
    {
        name: "addReviewNote",
        description: "Add a review note about the draft",
        paramsSchema: { type: "object", properties: { note: { type: "string" } }, required: ["note"] },
        invoke: async (params: { note: string }) => ({
            status: "success:update",
            apply: (prev) => ({ reviewNotes: [...prev.reviewNotes, params.note] }),
        }),
    },
    {
        name: "approveDraft",
        description: "Mark the draft as approved",
        paramsSchema: { type: "object", properties: {} },
        preChecks: [
            async ({ state }) =>
                state.draft ? { verdict: "allow" } : { verdict: "reject", reason: "There is no draft to approve" },
        ],
        invoke: async () => ({ status: "success:patch", value: { approved: true } }),
    },
];

const hat1Composer: HatComposer = {
    name: "writer",
    description: "Wear this to write or rewrite the draft",
    getBaselineContext: async () => "You are a concise technical writer.",
    toolNames: ["writeDraft"],
    recommendedQuestNames: ["write"],
};

const hat2Composer: HatComposer = {
    name: "reviewer",
    description: "Wear this to critique the draft and approve it when it is good enough",
    getBaselineContext: async () =>
        [
            "You are a strict reviewer.",
            "Check the draft for correctness, clarity and length.",
            "Add one review note per problem; approve only when no problems remain.",
        ].join("\n"),
    toolNames: ["addReviewNote", "approveDraft"],
    recommendedQuestNames: ["review"],
};

const hat3Composer: HatComposer = {
    name: "editor",
    description: "Wear this to fix the draft according to the review notes",
    getBaselineContext: async () => "You apply review notes to the draft without changing its intent.",
    toolNames: ["writeDraft"],
};

const quest1: Quest<SampleState> = {
    name: "write",
    description: "Write a first draft",
    requiredQuestNames: [],
    suggestedhats: [],
    definitionOfDone: ["A draft exists"],
    isDone: (state) => state.draft.length > 0,
};

const quest2: Quest<SampleState> = {
    name: "review",
    description: "Review the draft until it is approved",
    requiredQuestNames: ["write"],
    suggestedhats: ["editor"], // "reviewer" is merged in from hat2Composer.recommendedQuestNames
    definitionOfDone: ["The draft is approved"],
    isDone: (state) => state.approved,
};

export const sampleConfig: Config<SampleState> = new ConfigComposer<SampleState>()
    .appendTools(tools)
    .addHat(hat1Composer)
    .addHat(hat2Composer)
    .addHat(hat3Composer)
    .addQuest(quest1)
    .addQuest(quest2)
    .build("writer", initialState);
