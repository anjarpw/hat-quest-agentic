// A fluent builder for AgentConfig: add tools, hats and quests one by one, then `build()` checks
// that every name they refer to exists and hands back a plain AgentConfig.
//
//   const config = new Config<CashierState>(defaultSessionState)
//     .addTools(mcpTools)
//     .addTool("brew", { description, schema, fn })
//     .addHat("barista", { description: "Brews coffee", tools: ["brew"], contexts: [loadRecipes] })
//     .addQuest("brewCoffee", { requires: ["scanItems"], hats: ["barista"], definitionOfDone: [...], isDone: (s) => ... })
//     .initialHats(["barista"])
//     .build();

import type {
    AgentConfig,
    BusinessProcessTool,
    Guardrails,
    Hat,
    Limits,
    Quest,
    ResumingCheck,
} from "../model.js";

/** A tool without its name: `addTool` takes the name as its first argument. */
export type ToolSpec<S, P = any> = Omit<BusinessProcessTool<S, P>, "name">;

export interface HatSpec<S> {
    description: string;
    /** Names of tools added with addTool/addTools. Default: none. */
    tools?: string[];
    /** Text the hat sees every turn. A context may ignore the state: `() => Promise<string>` fits. */
    contexts?: Hat<S>["contexts"];
}

export interface QuestSpec<S> {
    /** Quests that must be complete before this one. Default: none. */
    requires?: string[];
    /** Hats recommended for this quest. Default: none. */
    hats?: string[];
    definitionOfDone?: string[];
    /** Checked when the agent marks the quest complete. */
    isDone: Quest<S>["validate"];
}

export class Config<S> {
    readonly #defaultSessionState: S;
    readonly #tools: Record<string, BusinessProcessTool<S>> = {};
    readonly #hats: Record<string, Hat<S>> = {};
    readonly #quests: Record<string, Quest<S>> = {};
    readonly #resumingCheck: Record<string, ResumingCheck<S>> = {};
    #initialHats: string[] = [];
    #guardrails: Guardrails<S> | undefined;
    #limits: Limits | undefined;

    constructor(defaultSessionState: S) {
        this.#defaultSessionState = defaultSessionState;
    }

    /** Adds ready-made tools, each under its own `name`. */
    addTools(tools: BusinessProcessTool<S>[] | Record<string, BusinessProcessTool<S>>): this {
        for (const tool of Array.isArray(tools) ? tools : Object.values(tools)) this.#putTool(tool);
        return this;
    }

    addTool<P>(name: string, spec: ToolSpec<S, P>): this {
        this.#putTool({ ...spec, name } as BusinessProcessTool<S, P>);
        return this;
    }

    addHat(name: string, spec: HatSpec<S>): this {
        if (name in this.#hats) throw new Error(`Hat "${name}" is already added`);
        this.#hats[name] = {
            description: spec.description,
            tools: [...(spec.tools ?? [])],
            contexts: [...(spec.contexts ?? [])],
        };
        return this;
    }

    addQuest(name: string, spec: QuestSpec<S>): this {
        if (name in this.#quests) throw new Error(`Quest "${name}" is already added`);
        this.#quests[name] = {
            requires: [...(spec.requires ?? [])],
            hats: [...(spec.hats ?? [])],
            definitionOfDone: [...(spec.definitionOfDone ?? [])],
            validate: spec.isDone,
        };
        return this;
    }

    /** The hats the agent wears when a run starts. */
    initialHats(names: string[]): this {
        this.#initialHats = [...names];
        return this;
    }

    guardrails(guardrails: Guardrails<S>): this {
        this.#guardrails = guardrails;
        return this;
    }

    limits(limits: Limits): this {
        this.#limits = limits;
        return this;
    }

    /** How to resume `tool` when a run is replayed after an earlier call to it. */
    resumingCheck<P>(tool: string, check: ResumingCheck<S, P>): this {
        this.#resumingCheck[tool] = check;
        return this;
    }

    /** Checks every reference and returns the config. Throws listing every problem found. */
    build(): AgentConfig<S> {
        const problems = this.#problems();
        if (problems.length) throw new Error(`Invalid agent config:\n- ${problems.join("\n- ")}`);

        const config: AgentConfig<S> = {
            defaultSessionState: this.#defaultSessionState,
            tools: { ...this.#tools },
            hats: Object.fromEntries(Object.entries(this.#hats).map(([k, h]) => [k, { ...h, tools: [...h.tools], contexts: [...h.contexts] }])),
            quests: Object.fromEntries(Object.entries(this.#quests).map(([k, q]) => [
                k, { ...q, requires: [...q.requires], hats: [...q.hats], definitionOfDone: [...q.definitionOfDone] },
            ])),
            initialHats: [...this.#initialHats],
        };
        if (this.#guardrails) config.guardrails = this.#guardrails;
        if (this.#limits) config.limits = { ...this.#limits };
        if (Object.keys(this.#resumingCheck).length) config.resumingCheck = { ...this.#resumingCheck };
        return config;
    }

    #putTool(tool: BusinessProcessTool<S>): void {
        if (!tool.name) throw new Error("A tool needs a name");
        if (tool.name in this.#tools) throw new Error(`Tool "${tool.name}" is already added`);
        this.#tools[tool.name] = tool;
    }

    #problems(): string[] {
        const problems: string[] = [];
        const missing = (kind: string, names: string[], known: Record<string, unknown>, where: string) => {
            for (const n of names) if (!(n in known)) problems.push(`${where} refers to unknown ${kind} "${n}"`);
        };

        for (const [name, hat] of Object.entries(this.#hats)) missing("tool", hat.tools, this.#tools, `Hat "${name}"`);
        for (const [name, quest] of Object.entries(this.#quests)) {
            missing("quest", quest.requires, this.#quests, `Quest "${name}"`);
            missing("hat", quest.hats, this.#hats, `Quest "${name}"`);
        }
        if (!this.#initialHats.length) problems.push("initialHats is empty: call .initialHats([...])");
        missing("hat", this.#initialHats, this.#hats, "initialHats");
        missing("tool", Object.keys(this.#resumingCheck), this.#tools, "resumingCheck");

        const cycle = this.#requiresCycle();
        if (cycle) problems.push(`Quests require each other in a cycle: ${cycle.join(" -> ")}`);
        return problems;
    }

    /** A cycle in the quests' `requires`, as a path that ends where it starts, or undefined. */
    #requiresCycle(): string[] | undefined {
        const done = new Set<string>();
        const visit = (name: string, path: string[]): string[] | undefined => {
            const at = path.indexOf(name);
            if (at >= 0) return [...path.slice(at), name];
            if (done.has(name)) return undefined;
            for (const r of this.#quests[name]?.requires ?? []) {
                const cycle = visit(r, [...path, name]);
                if (cycle) return cycle;
            }
            done.add(name);
            return undefined;
        };
        for (const name of Object.keys(this.#quests)) {
            const cycle = visit(name, []);
            if (cycle) return cycle;
        }
        return undefined;
    }
}
