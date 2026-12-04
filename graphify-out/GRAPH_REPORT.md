# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 38 files · ~21,987 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 350 nodes · 742 edges · 12 communities (11 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 14 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1eb78092`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- Config
- package.json
- nodes.ts
- tool.ts
- Channel
- config.ts
- model.ts
- langgraph.test.ts
- types.ts
- Demo: the FamilyMart cashier
- controlFlow.ts

## God Nodes (most connected - your core abstractions)
1. `Config` - 25 edges
2. `Mart` - 23 edges
3. `AgentConfig` - 21 edges
4. `compilerOptions` - 14 edges
5. `paymentProgress()` - 13 edges
6. `errorText()` - 11 edges
7. `runGuardrail()` - 11 edges
8. `RunHalt` - 11 edges
9. `diffLoopState()` - 9 edges
10. `LangraphProcess` - 9 edges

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

## Communities (12 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "Config"
Cohesion: 0.09
Nodes (18): Config, HatSpec, QuestSpec, CashierState, full(), initial, mcpTools, noArgs (+10 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (30): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+22 more)

### Community 3 - "nodes.ts"
Cohesion: 0.10
Nodes (39): recursionLimitFor(), acceptQuery(), adjustHat(), answered(), callId(), haltCalls(), invokeTools(), llm() (+31 more)

### Community 4 - "tool.ts"
Cohesion: 0.10
Nodes (18): PromptState, empty, hats, quests, CallOutcome, failed(), json(), LoadedTools (+10 more)

### Community 6 - "config.ts"
Cohesion: 0.07
Nodes (32): cashArgs, cashJson, counterContext(), familyMartConfig(), martTool(), martTools(), noArgs, noArgsJson (+24 more)

### Community 7 - "model.ts"
Cohesion: 0.12
Nodes (21): AskHuman, GuardrailInterrupt, runGuardrail(), EnsuredHats, ensureHats(), hats, S, state (+13 more)

### Community 8 - "langgraph.test.ts"
Cohesion: 0.09
Nodes (27): ArrayOps, FlowChangeUpdate, OnStreamFn, Runner, StateChanges, arrayInOut(), beforeAfter(), diffLoopState() (+19 more)

### Community 9 - "types.ts"
Cohesion: 0.10
Nodes (21): @langchain/langgraph, @langchain/ollama, LangraphProcessOptions, ModelReply, NodeContext, tokenCost(), ToolCallingModel, config (+13 more)

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

### Community 11 - "controlFlow.ts"
Cohesion: 0.19
Nodes (12): checkCallsEligibility(), CheckedCall, config, payTool, S, checkControlFlow(), CONTROL_FLOW_NAMES, createControlFlowSpecs() (+4 more)

## Knowledge Gaps
- **104 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+99 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 138 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `types.ts` to `langgraph.test.ts`, `package.json`, `nodes.ts`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Why does `Mart` connect `config.ts` to `types.ts`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `model.ts` to `Config`, `nodes.ts`, `tool.ts`, `config.ts`, `langgraph.test.ts`, `types.ts`, `controlFlow.ts`?**
  _High betweenness centrality (0.083) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _104 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `Config` be split into smaller, more focused modules?**
  _Cohesion score 0.08819345661450925 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._