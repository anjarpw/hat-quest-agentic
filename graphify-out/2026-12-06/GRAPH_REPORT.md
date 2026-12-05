# Graph Report - hat-quest-agentic  (2026-12-06)

## Corpus Check
- 16 files · ~12,340 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .sample 1, (none) 1)

## Summary
- 260 nodes · 474 edges · 9 communities (8 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 3 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0c080e6f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- package.json
- Mart
- config.ts
- langgraph.ts/index.ts
- composer.ts
- Demo: the FamilyMart cashier
- demo/index.ts

## God Nodes (most connected - your core abstractions)
1. `Mart` - 29 edges
2. `LangGraphRunner` - 18 edges
3. `itemOf()` - 15 edges
4. `compilerOptions` - 15 edges
5. `paymentProgress()` - 12 edges
6. `ControlState` - 10 edges
7. `find()` - 8 edges
8. `isUnitReady()` - 8 edges
9. `unitStatus()` - 8 edges
10. `Config` - 8 edges

## Surprising Connections (you probably didn't know these)
- `DemoRunner` --inherits--> `LangGraphRunner`  [EXTRACTED]
  src/demo/index.ts → src/adapter/langgraph.ts/index.ts
- `describeBasket()` --calls--> `unitStatus()`  [EXTRACTED]
  src/demo/config.ts → src/demo/mart.ts
- `LangGraphRunner` --implements--> `Runner`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `LangGraphRunner` --references--> `OnStreamFn`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `LangGraphRunner` --references--> `ControlTool`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/models/index.ts

## Import Cycles
- None detected.

## Communities (9 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+9 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (31): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+23 more)

### Community 3 - "Mart"
Cohesion: 0.14
Nodes (7): martFrom(), martTool(), basketQuantity(), Mart, paymentProgress(), preparationStatus(), preparationStepText()

### Community 4 - "config.ts"
Cohesion: 0.05
Nodes (57): barista, BASKET_ID, basketCheckTools, cashier, cashierNextStep(), coffeeTools, composer, cooker (+49 more)

### Community 5 - "langgraph.ts/index.ts"
Cohesion: 0.08
Nodes (40): ArrayOps, FlowChangeUpdate, OnStreamFn, ParamChanges, Runner, ToolCallEvent, balancedObjectAt(), diffControlState() (+32 more)

### Community 8 - "composer.ts"
Cohesion: 0.08
Nodes (21): assertNoQuestCycle(), ConfigComposer, hat1Composer, hat2Composer, hat3Composer, HatComposer, initialState, quest1 (+13 more)

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

### Community 13 - "demo/index.ts"
Cohesion: 0.18
Nodes (9): @langchain/ollama, martConfig, DemoRunner, env, lastEntry, llmModels, runner, started (+1 more)

## Knowledge Gaps
- **106 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+101 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 117 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Mart` connect `Mart` to `config.ts`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Why does `@langchain/ollama` connect `demo/index.ts` to `package.json`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Why does `@langchain/langgraph` connect `package.json` to `langgraph.ts/index.ts`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _106 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.0625 - nodes in this community are weakly interconnected._
- **Should `Mart` be split into smaller, more focused modules?**
  _Cohesion score 0.135632183908046 - nodes in this community are weakly interconnected._