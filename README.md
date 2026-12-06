# hat-quest-agentic

A small, framework-neutral wrapper for agentic loops, built around **state**, **hats** and **quests**.
It currently runs on LangGraph.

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
| Items in the basket | `basket`: one line per scanned unit, with its own id (`B1`, `B2`, ...) |
| Status of each item | `status`: `pending` or `ready`, plus `currentPreparationStep` for coffee and food |
| Whether scanning is finished | `scanConfirmed`: set when the agent marks the `scan` quest, cleared by any later scan |
| Whether payment is done | `payment`: flags `totalShown`, `paid`, `changeGiven`, `receiptPrinted`, `bagged`, `saleClosed`, plus the amounts |
| What can be sold | `items`: name, stock, price and type |

For example, a basket half way through preparation:

```json
{
  "basket": [
    { "basketId": "B1", "sku": "MN-WATER", "status": "ready" },
    { "basketId": "B2", "sku": "CF-LATTE", "status": "pending",
      "currentPreparationStep": "coffee brewed into the cup" },
    { "basketId": "B3", "sku": "FD-BENTO", "status": "pending" }
  ]
}
```

No call history is needed to see what is left: seal the latte's lid, prepare the bento, then take payment.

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

The customer brings a bottle of mineral water and a bag of potato chips, asks for a caffe latte and a
chicken bento, and pays with a Rp 100,000 note.

**Hats**

| Hat | Focus | Tools |
|---|---|---|
| `cashier` (worn first) | Scanning and payment | `scanItem`, `showTotal`, `receiveCash`, `giveChange`, `payByQris`, `tapCard`, `printReceipt`, `bagItems`, `closeSale` |
| `barista` | Coffee | `checkItemInBasket`, `placeCup`, `brewCoffee`, `addSyrup`, `addIce`, `sealLid` |
| `cooker` | Food | `checkItemInBasket`, `unwrapFood`, `reheatFood`, `addCutlery` |

**Quests**

| Quest | Requires | Done when | Checked by |
|---|---|---|---|
| `scan` | - | Everything the customer brought or asked for is in the basket | The agent marks it (`setDone` sets `scanConfirmed`): only it knows the request |
| `prepare` | `scan` | Every coffee and food unit is ready | `isDone(state)` only |
| `pay` | `scan`, `prepare` | Paid, receipt printed, items bagged, sale closed | `isDone(state)` only |

An expected run:

1. `cashier` scans the four items and marks `scan` as completed
2. Changes hat to `barista`, which prepares the latte
3. Changes hat to `cooker`, which prepares the bento
4. Changes back to `cashier`, which takes payment and closes the sale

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
  .build("initialHatName", initialState);

const runner = new LangGraphRunner(config, { "my-model": chatModel }); // keyed by the hats' llmModelName
runner.registerStream((change) => console.log(change));
await runner.run("what the user asks for");
```

Set `stateSchema` (a JSON Schema of your state) on the config so the LLM understands each field.

## Running the demo

Needs Node.js 20.12 or later and [Ollama](https://ollama.com) running locally.

```sh
npm install
cp .env.sample .env      # choose the models
ollama pull lfm3:1.7b    # or whichever models you set in .env
npm run demo:cashier     # the mart cashier (`npm run demo` is the same)
npm run demo:weather     # the weather trip
```

The weather demo uses only the `qwen` model, so it reads `DEMO_MODEL_QWEN`, `DEMO_NUM_CTX` and `DEMO_THINK` from `.env`.

## Project layout

| Path | Contents |
|---|---|
| `src/models` | Types: `Hat`, `Quest`, `Tool`, `Config`, `ControlState`, `Memo` |
| `src/helper` | `ConfigComposer`, context generation, control tools |
| `src/adapter` | The `Runner` contract and the LangGraph adapter |
| `src/demo/cashier` | The FamMart cashier demo ([details](src/demo/README.md)) |
| `src/demo/weather` | The weather trip demo: weatherman and logistic hats, three quests |

## Current limitations

- The whole state is sent on every call. Token savings have not been measured here.
- No guardrails on the query, hat change or ending, and no pause for a human: a check that answers
  `ask` is only reported to the LLM.
- A reply without tool calls ends the run, even with quests still open.
- Quest prerequisites guide the context but are not enforced.
- A run cannot be saved and resumed.
