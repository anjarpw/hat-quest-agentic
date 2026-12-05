# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 15 files · ~6,408 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 197 nodes · 318 edges · 10 communities (8 shown, 2 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2e7b2e39`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- package.json
- composer.ts
- config.ts
- tools.ts
- Mart
- LangGraphRunner
- models/index.ts
- Demo: the FamilyMart cashier

## God Nodes (most connected - your core abstractions)
1. `Mart` - 23 edges
2. `compilerOptions` - 14 edges
3. `LangGraphRunner` - 13 edges
4. `paymentProgress()` - 12 edges
5. `Config` - 8 edges
6. `scripts` - 7 edges
7. `find()` - 7 edges
8. `itemOf()` - 7 edges
9. `ControlState` - 7 edges
10. `Demo: the FamilyMart cashier` - 7 edges

## Surprising Connections (you probably didn't know these)
- `LangGraphRunner` --implements--> `Runner`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `martFrom()` --calls--> `Mart`  [EXTRACTED]
  src/demo/config.ts → src/demo/mart.ts
- `LangGraphRunner` --references--> `OnStreamFn`  [EXTRACTED]
  src/adapter/langgraph.ts/index.ts → src/adapter/contract.ts
- `getFlowControlToolsWithZodSchema()` --calls--> `generateAddMemo()`  [EXTRACTED]
  src/helper/contextGenerator.ts → src/helper/controlFlow.ts
- `getFlowControlToolsWithZodSchema()` --calls--> `generateChangeHat()`  [EXTRACTED]
  src/helper/contextGenerator.ts → src/helper/controlFlow.ts

## Import Cycles
- None detected.

## Communities (10 total, 2 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (31): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+23 more)

### Community 3 - "composer.ts"
Cohesion: 0.12
Nodes (14): assertNoQuestCycle(), ConfigComposer, hat1Composer, hat2Composer, hat3Composer, HatComposer, initialState, quest1 (+6 more)

### Community 4 - "config.ts"
Cohesion: 0.10
Nodes (18): barista, cashier, coffeeTools, composer, cooker, foodTools, initialState, martConfig (+10 more)

### Community 5 - "tools.ts"
Cohesion: 0.25
Nodes (6): PostCheck, PostCheckParams, PreCheck, PreCheckParams, ToolInvocationVerdict, ToolResult

### Community 6 - "Mart"
Cohesion: 0.11
Nodes (19): Action, BasketLine, basketQuantity(), basketTotal(), currentSale(), did(), exampleItems(), find() (+11 more)

### Community 8 - "models/index.ts"
Cohesion: 0.11
Nodes (24): @langchain/langgraph, ArrayOps, FlowChangeUpdate, ParamChanges, Runner, graphAnnotation(), GraphState, GraphUpdate (+16 more)

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

## Knowledge Gaps
- **92 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+87 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 104 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `models/index.ts` to `package.json`?**
  _High betweenness centrality (0.224) - this node is a cross-community bridge._
- **Why does `Config` connect `models/index.ts` to `composer.ts`, `config.ts`, `LangGraphRunner`?**
  _High betweenness centrality (0.134) - this node is a cross-community bridge._
- **Why does `Mart` connect `Mart` to `config.ts`?**
  _High betweenness centrality (0.124) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _92 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.0625 - nodes in this community are weakly interconnected._
- **Should `composer.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12105263157894737 - nodes in this community are weakly interconnected._