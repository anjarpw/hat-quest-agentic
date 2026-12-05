# Graph Report - hat-quest-agentic  (2026-12-06)

## Corpus Check
- 17 files · ~14,039 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .sample 1, (none) 1)

## Summary
- 275 nodes · 485 edges · 13 communities (11 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5986348e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- package.json
- Mart
- config.ts
- langgraph.ts/index.ts
- mart.ts
- contextGenerator.ts
- composer.ts
- itemOf
- hat-quest-agentic
- .showScannedItemsInBasket
- describeItems

## God Nodes (most connected - your core abstractions)
1. `Mart` - 30 edges
2. `LangGraphRunner` - 18 edges
3. `itemOf()` - 15 edges
4. `compilerOptions` - 15 edges
5. `paymentProgress()` - 10 edges
6. `ControlState` - 10 edges
7. `hat-quest-agentic` - 10 edges
8. `isUnitReady()` - 8 edges
9. `unitStatus()` - 8 edges
10. `Config` - 8 edges

## Surprising Connections (you probably didn't know these)
- `LangGraphRunner` --references--> `ControlTool`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/models/index.ts
- `DemoRunner` --inherits--> `LangGraphRunner`  [EXTRACTED]
  src/demo/index.ts → src/adapter/langgraph.ts/index.ts
- `describeBasket()` --calls--> `unitStatus()`  [EXTRACTED]
  src/demo/config.ts → src/demo/mart.ts
- `cashierNextStep()` --calls--> `paymentProgress()`  [EXTRACTED]
  src/demo/config.ts → src/demo/mart.ts
- `LangGraphRunner` --implements--> `Runner`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts

## Import Cycles
- None detected.

## Communities (13 total, 2 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+9 more)

### Community 2 - "package.json"
Cohesion: 0.05
Nodes (39): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+31 more)

### Community 3 - "Mart"
Cohesion: 0.13
Nodes (8): martFrom(), martTool(), basketQuantity(), Mart, newPayment(), paymentProgress(), preparationStatus(), printNarrator()

### Community 4 - "config.ts"
Cohesion: 0.08
Nodes (24): barista, BASKET_ID, basketCheckTools, cashier, cashierNextStep(), coffeeTools, composer, cooker (+16 more)

### Community 5 - "langgraph.ts/index.ts"
Cohesion: 0.09
Nodes (27): ArrayOps, FlowChangeUpdate, OnStreamFn, ParamChanges, Runner, ToolCallEvent, balancedObjectAt(), diffControlState() (+19 more)

### Community 6 - "mart.ts"
Cohesion: 0.11
Nodes (16): Action, BasketLine, BasketListing, BasketStatus, exampleItems(), EXTRAS, Item, ItemListing (+8 more)

### Community 7 - "contextGenerator.ts"
Cohesion: 0.26
Nodes (12): describeQuest(), generateContextByDefault(), getFlowControlToolsWithZodSchema(), isMemoForHat(), isQuestCompleted(), ChangeHatParams, generateAddMemo(), generateChangeHat() (+4 more)

### Community 8 - "composer.ts"
Cohesion: 0.09
Nodes (22): assertNoQuestCycle(), ConfigComposer, hat1Composer, hat2Composer, hat3Composer, HatComposer, initialState, quest1 (+14 more)

### Community 9 - "itemOf"
Cohesion: 0.32
Nodes (11): describeBasket(), describeBasketToPrepare(), hasUnitsToPrepare(), pendingHandovers(), basketTotal(), isUnitReady(), itemOf(), nextStep() (+3 more)

### Community 10 - "hat-quest-agentic"
Cohesion: 0.08
Nodes (23): Background, Case study for hat and quest: the same mart, Case study for state: the mart cashier, Concepts, Current limitations, Defining your own agent, Hat: direction toward the goal, hat-quest-agentic (+15 more)

### Community 11 - ".showScannedItemsInBasket"
Cohesion: 0.50
Nodes (3): narrate(), rupiah(), scannedItems()

## Knowledge Gaps
- **117 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+112 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 128 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Mart` connect `Mart` to `config.ts`, `mart.ts`, `itemOf`, `.showScannedItemsInBasket`, `describeItems`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **Why does `@langchain/langgraph` connect `package.json` to `langgraph.ts/index.ts`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _117 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.046511627906976744 - nodes in this community are weakly interconnected._
- **Should `Mart` be split into smaller, more focused modules?**
  _Cohesion score 0.12701612903225806 - nodes in this community are weakly interconnected._
- **Should `config.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._