# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 16 files · ~8,364 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 220 nodes · 378 edges · 9 communities (8 shown, 1 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ed961b59`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- package.json
- composer.ts
- config.ts
- tools.ts
- Mart
- langgraph.ts/index.ts
- Demo: the FamilyMart cashier

## God Nodes (most connected - your core abstractions)
1. `Mart` - 27 edges
2. `LangGraphRunner` - 17 edges
3. `compilerOptions` - 15 edges
4. `paymentProgress()` - 12 edges
5. `find()` - 8 edges
6. `Config` - 8 edges
7. `ControlState` - 8 edges
8. `scripts` - 7 edges
9. `Tool` - 7 edges
10. `Demo: the FamilyMart cashier` - 7 edges

## Surprising Connections (you probably didn't know these)
- `LangGraphRunner` --references--> `ControlTool`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/models/index.ts
- `martFrom()` --calls--> `Mart`  [EXTRACTED]
  src/demo/config.ts → src/demo/mart.ts
- `LangGraphRunner` --implements--> `Runner`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `LangGraphRunner` --references--> `OnStreamFn`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `runDomainTool()` --calls--> `getExposedTools()`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/helper/contextGenerator.ts

## Import Cycles
- None detected.

## Communities (9 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+9 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (31): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+23 more)

### Community 3 - "composer.ts"
Cohesion: 0.10
Nodes (27): assertNoQuestCycle(), ConfigComposer, hat1Composer, hat2Composer, hat3Composer, HatComposer, initialState, quest1 (+19 more)

### Community 4 - "config.ts"
Cohesion: 0.07
Nodes (24): @langchain/ollama, barista, cashier, coffeeTools, composer, cooker, foodTools, initialState (+16 more)

### Community 5 - "tools.ts"
Cohesion: 0.25
Nodes (6): PostCheck, PostCheckParams, PreCheck, PreCheckParams, ToolInvocationVerdict, ToolResult

### Community 6 - "Mart"
Cohesion: 0.09
Nodes (22): Action, BasketLine, basketQuantity(), basketTotal(), currentSale(), describeItems(), did(), exampleItems() (+14 more)

### Community 8 - "langgraph.ts/index.ts"
Cohesion: 0.11
Nodes (18): ArrayOps, FlowChangeUpdate, OnStreamFn, ParamChanges, Runner, diffControlState(), graphAnnotation(), GraphState (+10 more)

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

## Knowledge Gaps
- **96 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+91 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 107 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Mart` connect `Mart` to `config.ts`?**
  _High betweenness centrality (0.136) - this node is a cross-community bridge._
- **Why does `@langchain/ollama` connect `config.ts` to `package.json`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Why does `@langchain/langgraph` connect `package.json` to `langgraph.ts/index.ts`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _96 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.0625 - nodes in this community are weakly interconnected._
- **Should `composer.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0960960960960961 - nodes in this community are weakly interconnected._