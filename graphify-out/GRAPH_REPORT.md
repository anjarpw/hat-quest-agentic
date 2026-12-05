# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 13 files · ~4,962 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 163 nodes · 245 edges · 9 communities (7 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ff43a0be`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- package.json
- composer.ts
- scripts
- Mart
- contextGenerator.ts
- mart.ts
- Demo: the FamilyMart cashier

## God Nodes (most connected - your core abstractions)
1. `Mart` - 21 edges
2. `compilerOptions` - 14 edges
3. `paymentProgress()` - 11 edges
4. `scripts` - 7 edges
5. `find()` - 7 edges
6. `itemOf()` - 7 edges
7. `Demo: the FamilyMart cashier` - 7 edges
8. `isReady()` - 6 edges
9. `ConfigComposer` - 6 edges
10. `basketQuantity()` - 5 edges

## Surprising Connections (you probably didn't know these)
- `getFlowControlToolsWithZodSchema()` --calls--> `generateAddMemo()`  [EXTRACTED]
  src/helper/contextGenerator.ts → src/helper/controlFlow.ts
- `getFlowControlToolsWithZodSchema()` --calls--> `generateChangeHat()`  [EXTRACTED]
  src/helper/contextGenerator.ts → src/helper/controlFlow.ts
- `getFlowControlToolsWithZodSchema()` --calls--> `generateMarkQuestAsCompleted()`  [EXTRACTED]
  src/helper/contextGenerator.ts → src/helper/controlFlow.ts

## Import Cycles
- None detected.

## Communities (9 total, 2 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 2 - "package.json"
Cohesion: 0.08
Nodes (25): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+17 more)

### Community 3 - "composer.ts"
Cohesion: 0.08
Nodes (24): assertNoQuestCycle(), composer, ConfigComposer, hat1Composer, hat2Composer, hat3Composer, HatComposer, initialState (+16 more)

### Community 5 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, clean, demo, dev, test, typecheck

### Community 8 - "contextGenerator.ts"
Cohesion: 0.12
Nodes (18): ArrayOps, FlowChangeUpdate, OnStreamFn, ParamChanges, Runner, describeQuest(), generateContextByDefault(), getFlowControlToolsWithZodSchema() (+10 more)

### Community 9 - "mart.ts"
Cohesion: 0.16
Nodes (16): Action, BasketLine, basketQuantity(), basketTotal(), currentSale(), did(), find(), isReady() (+8 more)

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

## Knowledge Gaps
- **80 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+75 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 91 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/ollama` connect `package.json` to `composer.ts`?**
  _High betweenness centrality (0.147) - this node is a cross-community bridge._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Why does `Mart` connect `Mart` to `mart.ts`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _80 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
- **Should `composer.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08403361344537816 - nodes in this community are weakly interconnected._