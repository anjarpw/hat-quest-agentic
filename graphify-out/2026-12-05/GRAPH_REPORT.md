# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 36 files · ~21,101 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 332 nodes · 722 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 30 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b337b402`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- Config
- package.json
- nodes.ts
- tool.ts
- Channel
- tools.ts
- model.ts
- langgraph.test.ts
- tool.test.ts
- Demo: the FamilyMart cashier

## God Nodes (most connected - your core abstractions)
1. `Config` - 25 edges
2. `Mart` - 22 edges
3. `AgentConfig` - 21 edges
4. `martTools()` - 18 edges
5. `compilerOptions` - 14 edges
6. `paymentProgress()` - 13 edges
7. `errorText()` - 11 edges
8. `runGuardrail()` - 11 edges
9. `RunHalt` - 11 edges
10. `diffLoopState()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `acceptQuery()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `acceptQuery()` --calls--> `handleQuery()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/query.ts
- `adjustHat()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `adjustHat()` --calls--> `ensureHats()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/hat.ts

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "Config"
Cohesion: 0.09
Nodes (18): Config, HatSpec, QuestSpec, CashierState, full(), initial, mcpTools, noArgs (+10 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (29): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+21 more)

### Community 3 - "nodes.ts"
Cohesion: 0.10
Nodes (38): recursionLimitFor(), acceptQuery(), adjustHat(), answered(), callId(), haltCalls(), invokeTools(), loadHatTools() (+30 more)

### Community 4 - "tool.ts"
Cohesion: 0.09
Nodes (31): llm(), toolSpecs(), checkCallsEligibility(), CheckedCall, config, payTool, S, ToolCallReply (+23 more)

### Community 6 - "tools.ts"
Cohesion: 0.08
Nodes (33): Action, BasketLine, basketQuantity(), basketTotal(), currentSale(), did(), exampleItems(), find() (+25 more)

### Community 7 - "model.ts"
Cohesion: 0.12
Nodes (24): businessTool(), AskHuman, checkCallsAfterInvocation(), checkCallsBeforeInvocation(), GuardrailInterrupt, runGuardrail(), EnsuredHats, ensureHats() (+16 more)

### Community 8 - "langgraph.test.ts"
Cohesion: 0.09
Nodes (27): ArrayOps, FlowChangeUpdate, OnStreamFn, Runner, StateChanges, arrayInOut(), beforeAfter(), diffLoopState() (+19 more)

### Community 9 - "tool.test.ts"
Cohesion: 0.25
Nodes (4): config, S, state, tool

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

## Knowledge Gaps
- **96 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+91 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 127 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `package.json` to `langgraph.test.ts`, `nodes.ts`?**
  _High betweenness centrality (0.141) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `model.ts` to `Config`, `nodes.ts`, `tool.ts`, `tools.ts`, `langgraph.test.ts`, `tool.test.ts`?**
  _High betweenness centrality (0.127) - this node is a cross-community bridge._
- **Why does `Config` connect `Config` to `tools.ts`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Are the 15 inferred relationships involving `martTools()` (e.g. with `.addCutlery()` and `.bagItems()`) actually correct?**
  _`martTools()` has 15 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _96 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `Config` be split into smaller, more focused modules?**
  _Cohesion score 0.08819345661450925 - nodes in this community are weakly interconnected._