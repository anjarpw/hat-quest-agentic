# hat-quest-agentic

A small, framework-neutral wrapper for agentic loops, built around **state**, **hats** and **quests**.
It currently runs on a plain call-the-model / run-the-tools loop (`PropietaryRunner`); the `Runner` contract leaves room for other frameworks.

## Background

- In an agentic loop, the tokens sent to the LLM keep growing as the loop grows: every call and every
  result is appended to the history.
- What if the developer defines a **state** that holds the progress towards what needs to be achieved?
- A state made of objects, status checks and item counts gives a clearer picture of what has been
  achieved, what has not, and what remains.
- A **dynamic system context**, rebuilt before every model call, explains that current state to the LLM.
  The model then needs only its latest reply and the tool results, not the whole conversation.

## Case study for state: the mart cashier

A cashier serving a customer needs to track:

| What to track | In the demo's `MartState` |
|---|---|
| Items in the basket | `basket`: one line per scan, with its own id (`B1`, `B2`, ...), its `sku`, `quantity` and `selectedOptions` |
| What is left to do for each item | `todoChecklists`: the steps of the line (`iceAdded`, `syrupAdded:<flavor>`, `milkAdded:<variant>`, `sugarAdded:<level>`, `utensilAdded:<cutlery>`, `reheated`), each `true` once done |
| Status of each item | `status`: `requested` until every step of its checklist is done, then `ready` |
| Whether scanning is finished | `scanAllConfirmed`: set when the agent marks the `scanAll` quest, cleared by any later scan |
| What can be sold | `availableItems`: name, `sku`, stock, type (`coffee`, `food` or `ordinary`) and the options it can be ordered with |

For example, a basket half way through preparation:

```json
{
  "basket": [
    { "id": "B1", "sku": "OR-WATER", "quantity": 1, "status": "ready", "todoChecklists": {} },
    { "id": "B2", "sku": "CF-LATTE", "quantity": 1, "status": "requested",
      "selectedOptions": { "temperature": "iced", "milk": "oat" },
      "todoChecklists": { "iceAdded": true, "milkAdded:oat": false } },
    { "id": "B3", "sku": "FD-BENTO-CHICKEN", "quantity": 1, "status": "requested",
      "selectedOptions": { "cutlery": "chopsticks" },
      "todoChecklists": { "utensilAdded:chopsticks": false } }
  ]
}
```

No call history is needed to see what is left: add the oat milk to the latte and the chopsticks to the bento.

State changes only through tools. A tool returns a result (`failed`, `success:patch`,
`success:update` or `success:replace`) that is then applied to the state.

## Concepts

### Hat: direction toward the goal

A hat is the role the agent is playing right now.

- Focuses on one particular thing at a time: only one hat is worn at once
- Limits the tools: the agent can only use the tools of its hat
- Brings its own context, built from the current state (`getBaselineContext(state)`)
- Names the model to use (`llmModelName`), so a hat can run on a different model
- Can be changed by the agent with the `CF_changeHat` control tool

### Quest: the goal

A quest says what to aim for.

- Describes what to do
- Contains a definition of done, read by the LLM
- Directs how the state should end up. `isDone(state)` is required and is the only source of
  completion: a quest has no flag of its own. An optional `setDone(state)` lets the agent mark the
  quest with `CF_markQuestAsCompleted`, which changes the state so that `isDone` becomes true
- May require other quests first, and may suggest which hat to wear

### Memo

Anything the state has no field for can be kept as a short note with `CF_addMemo`, optionally
addressed to particular hats.

## Case study for hat and quest: the same mart

The customer orders an iced caffe latte with oat milk and vanilla syrup, a hot americano with less
sugar, a chicken bento with chopsticks, a mineral water and two chocolate bars.

**Hats**

| Hat | Focus | Tools |
|---|---|---|
| `cashier` (worn first) | Scan the order into the basket, nothing else | `scanItem` |
| `kitchen` | Treat each coffee and food line that is not ready | `addIce`, `addSyrup`, `addMilk`, `addSugar`, `addUtensil`, `reheat` |

**Quests**

| Quest | Requires | Done when | Checked by |
|---|---|---|---|
| `scanAll` | - | Every item the customer asked for is in the basket, ready or not | The agent marks it (`setDone` sets `scanAllConfirmed`): only it knows the order |
| `prepareAll` | `scanAll` | The basket is not empty and every coffee and food line is `ready` | `isDone(state)` only |

An expected run:

1. `cashier` scans the five order lines (`B1`..`B5`) with their options and marks `scanAll` as completed
2. Changes hat to `kitchen`, which does the steps of the latte, the americano and the bento
3. `prepareAll` becomes done by itself as the last step lands, and the run ends

More in the [demo's own page](src/demo/README.md).

## Case study for a second demo: the weather trip

A traveller asks for the weather of every day from 2026-12-01 to 2026-12-07, and for the equipment to
bring. Two hats share the work, and the hat that owns the equipment may only use what its tool gives.

**Hats**

| Hat | Focus | Tools |
|---|---|---|
| `weatherman` (worn first) | The timeline and the weather report | `setRange`, `getWeather` |
| `logistic` | The equipment to bring | `getEquipment` |

**Quests**

| Quest | Requires | Done when | Checked by |
|---|---|---|---|
| `setTimeline` | - | The range (`rangeFrom`, `rangeTo`) is set | `isDone(state)` only |
| `gatherWeather` | `setTimeline` | Every day in the range has an entry in `reportByDay` | `isDone(state)` only |
| `prepareEquipment` | `gatherWeather` | The agent confirmed the list, and `getEquipment` was called for every day in the range | The agent marks it (`setDone` sets `equipmentConfirmed`) |

`equipmentsToBring` is filled only by `getEquipment`, so the model cannot invent an item, and
`equipmentByDay` records the days it was called for. Any change to the list (or a new range) clears
`equipmentConfirmed`, and the confirmation only counts once every day of the range has an entry in
`equipmentByDay`. The quest reads only the state; it never looks the answer up itself.

## How the loop works

```
START -> query -> adjustHat -> llm --> runTool -> adjustHat ...
                                  \--> END (a reply without tool calls)
```

Before each model call, the context is rebuilt with: the task, the current hat, the other hats, the
open quests (ready or blocked), the memos for this hat, the state schema and the current state.
After that system message come only the latest AI message and its tool results.

## Defining your own agent

```ts
const config = new ConfigComposer<MyState>()
  .appendTools(tools)     // Tool<Params, MyState>[]
  .addHat(hat)
  .addQuest(quest)
  .addStateSchema(schema) // JSON Schema of MyState
  .build("initialhat", initialState);

// defaultCallbacks: the hat's context as the system message, then the history; the second argument watches the run
const runner = new PropietaryRunner(
  defaultCallbacks(config, (change) => console.log(change)),
  config,
  { "my-model": new OllamaLoopModel({ model: "qwen3:8b" }) }, // keyed by the hats' llmModelName
);
await runner.run("what the user asks for");
```

`addStateSchema` takes a JSON Schema of your state (it ends up in `Config.stateSchema`). Put a
`description` on each field so the LLM understands it: the schema is the first thing in its context.

## Running the demo

Needs Node.js 20.12 or later and [Ollama](https://ollama.com) running locally.

```sh
npm install
cp .env.sample .env      # choose the models
ollama pull lfm3:1.7b    # or whichever models you set in .env
npm run demo:cashier     # the mart cashier (`npm run demo` is the same)
npm run demo:weather     # the weather trip
```

Both demos use only the `qwen` model name, so they read `DEMO_MODEL_QWEN`, `DEMO_NUM_CTX` and `DEMO_THINK` from `.env`.
The model must be able to call tools; `granite4.1:3b` is known to work for the cashier demo (see [the demo page](src/demo/README.md#settings-and-models)).

## Project layout

| Path | Contents |
|---|---|
| `src/models` | Types: `Hat`, `Quest`, `Tool`, `Config`, `ControlState`, `Memo` |
| `src/helper` | `ConfigComposer`, context generation, control tools |
| `src/adapter` | The `Runner` contract, the default callbacks and the framework-free `PropietaryRunner` |
| `src/demo/cashier` | The mart cashier demo: cashier and kitchen hats, two quests ([details](src/demo/README.md)) |
| `src/demo/weather` | The weather trip demo: weatherman and logistic hats, three quests |

## Current limitations

- The whole state is sent on every call. Token savings have not been measured here.
- No guardrails on the query, hat change or ending, and no pause for a human: a check that answers
  `ask` is only reported to the LLM.
- A reply without tool calls ends the run, even with quests still open.
- Quest prerequisites guide the context but are not enforced.
- A run cannot be saved and resumed.
