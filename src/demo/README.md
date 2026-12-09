# Demo: the mart cashier

A small, made-up store for showing how the agent wears a hat, works through quests and calls tools.
Nothing here talks to a real system.

```sh
npm run demo:cashier                      # LangGraph runner, or whatever DEMO_RUNNER says
npm run demo:cashier -- agentic-loop      # the framework-free loop
```

To pick a demo, a runner and the settings from a prompt, run `npm run demo` (`npm run demo -- weather` skips the first question, `npm run demo -- weather agentic-loop` the first two).

Both demos run on either runner: `langgraph` (`LangGraphRunner`) or `agentic-loop` (`AgenticLoopRunner`, a plain call-the-model / run-the-tools loop). Each demo's `index.ts` exports a function that takes the runner type (`runCashierDemo`, `runWeatherDemo`). The `agentic-loop` runner does not recover tool calls a model writes as plain text, nor retry after an unknown tool name, so small models may behave differently there.

## The story

A customer walks up to the counter and orders in one go:

> an iced caffe latte with oat milk and vanilla syrup, and a hot americano with less sugar. Also one
> chicken bento with chopsticks, a mineral water and two chocolate bars.

Two people serve them, one after the other, and each is a **hat**:

1. The **cashier** scans everything the customer asked for into the **basket**, with the options chosen
   for each coffee and food item. Then the cashier confirms that the order is fully scanned.
2. The **kitchen** goes through the basket and does what each coffee and food item still needs: add ice,
   syrup, milk, sugar, cutlery, or reheat. When every one is done, the order is ready.

## The state

`MartState` (`mart.ts`) is all the agent has to read; the JSON Schema of it is given to the LLM first.

| Field | Meaning |
|---|---|
| `availableItems` | What the mart sells: `name`, `sku`, `quantity` in stock, `itemType` (`coffee`, `food` or `ordinary`) and the `options` it can be ordered with |
| `basket` | What was scanned, one line per scan, each with its own id (`B1`, `B2`, ...) |
| `scanAllConfirmed` | Whether the cashier confirmed that every item of the order is in the basket. Scanning another item clears it |

A basket line (`BasketItem`):

| Field | Meaning |
|---|---|
| `id` | `B` and one more than the highest number in the basket |
| `sku`, `quantity` | The item and how many. A coffee or food item is always quantity 1 (scan it once per unit); an ordinary item may have any quantity |
| `selectedOptions` | The options chosen, e.g. `{ "temperature": "iced", "milk": "oat" }` |
| `todoChecklists` | The steps still to do or done for this line, each `true` once done |
| `status` | `requested` until every step of its checklist is done, then `ready`. An ordinary item is `ready` as soon as it is scanned |

### The items

| Item | SKU | Type | Options |
|---|---|---|---|
| Caffe latte | `CF-LATTE` | coffee | temperature, syrup, milk, sugar |
| Americano | `CF-AMERICANO` | coffee | temperature, syrup, sugar |
| Cappuccino | `CF-CAPPUCCINO` | coffee | temperature, syrup, milk, sugar |
| Chicken bento | `FD-BENTO-CHICKEN` | food | cutlery |
| Beef curry rice | `FD-CURRY-BEEF` | food | cutlery (and it must be reheated) |
| Onigiri tuna | `FD-ONIGIRI-TUNA` | food | none |
| Mineral water | `OR-WATER` | ordinary | none |
| Potato chips | `OR-CHIPS` | ordinary | none |
| Chocolate bar | `OR-CHOCOLATE` | ordinary | none |

Values: temperature `hot`/`iced`; syrup `none`/`vanilla`/`caramel`/`hazelnut`; milk
`whole`/`oat`/`soy`/`almond`; sugar `none`/`less`/`normal`/`extra`; cutlery
`none`/`spoon`/`fork`/`chopsticks`.

### The checklist

When a line is scanned, its checklist is built from the options chosen. Each step is `false` until done:

| Step | When it appears | Done by |
|---|---|---|
| `iceAdded` | temperature is `iced` | `addIce` |
| `syrupAdded:<flavor>` | syrup is not `none` | `addSyrup` |
| `milkAdded:<variant>` | a milk is chosen | `addMilk` |
| `sugarAdded:<level>` | sugar is not `none` | `addSugar` |
| `utensilAdded:<cutlery>` | cutlery is not `none` | `addUtensil` |
| `reheated` | the beef curry rice | `reheat` |

## Tools

State changes only through tools. Every tool checks its params and fails with a reason the agent can
read (unknown SKU, not enough stock, an option the item does not have, a step the line does not need,
a step already done), so it can correct course on its next turn.

| Tool | Params | What it does |
|---|---|---|
| `scanItem` | `sku`, `quantity?`, `selectedOptions?` | Puts the item in the basket with a new id and its checklist; clears `scanAllConfirmed` |
| `addIce` | `basketItemId` | Marks `iceAdded` |
| `addSyrup` | `basketItemId`, `flavor` | Marks `syrupAdded:<flavor>` |
| `addMilk` | `basketItemId`, `variant` | Marks `milkAdded:<variant>` |
| `addSugar` | `basketItemId`, `level` | Marks `sugarAdded:<level>` |
| `addUtensil` | `basketItemId`, `cutlery` | Marks `utensilAdded:<cutlery>` |
| `reheat` | `basketItemId` | Marks `reheated` |

After each step, the line's `status` is recomputed from its checklist.

## Hats

| Hat | Focus | Tools |
|---|---|---|
| `cashier` (worn first) | Scan the order into the basket, nothing else | `scanItem` |
| `kitchen` | Treat each coffee and food line that is not ready | `addIce`, `addSyrup`, `addMilk`, `addSugar`, `addUtensil`, `reheat` |

The kitchen's context lists each line that still needs treatment, with the steps left. The cashier's
context tells it, once the order is confirmed, to hand over by calling `CF_changeHat` with
`hatName: "kitchen"`; a small model does not do so on its own.

## Quests

| Quest | Requires | Done when | Checked by |
|---|---|---|---|
| `scanAll` | - | Every item the customer asked for is in the basket, ready or not | The agent marks it with `CF_markQuestAsCompleted` (`setDone` sets `scanAllConfirmed`): only it knows the order |
| `prepareAll` | `scanAll` | The basket is not empty and every coffee and food line is `ready` | `isDone(state)` only |

## An expected run

1. `cashier` scans the five order lines (`B1`..`B5`) with their options.
2. `cashier` marks `scanAll` as completed, then changes hat to `kitchen`.
3. `kitchen` does the steps of the latte, the americano and the bento. `prepareAll` becomes done by itself
   as the last step lands, and the run ends.

The run prints the hat changes, each tool call with its reply, the quests whenever they change, and the
final basket.

## Settings and models

Settings come from `.env` (see `.env.sample`) or the shell:

| Variable | Meaning | Default |
|---|---|---|
| `DEMO_RUNNER` | `langgraph` or `agentic-loop`; the runner argument or the wizard overrides it | `langgraph` |
| `DEMO_MODEL_QWEN` | The Ollama model that serves the config's `qwen` model name | `lfm3:1.7b` |
| `DEMO_NUM_CTX` | Context window in tokens, shared by prompt and reply | `16384` |
| `DEMO_THINK` | `1` lets thinking models think before answering | off |

The model must be able to call tools properly. Tried so far:

- `granite4.1:3b`: works; the whole run takes about two minutes.
- `qwen3.5:2b`: loops, scanning the same items again.
- `mistral:latest`: writes the tool calls as text instead of making them.
- `qwen3-coder:30b`: does not fit in memory on the development machine.
