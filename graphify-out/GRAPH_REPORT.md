# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 31 files · ~16,219 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 237 nodes · 505 edges · 12 communities (11 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 12 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `11248afe`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- langgraph.ts
- types.ts
- Channel
- limits.ts
- nodes.ts
- langgraph.test.ts
- tool.ts
- flowChange.ts
- prompt.ts

## God Nodes (most connected - your core abstractions)
1. `AgentConfig` - 18 edges
2. `compilerOptions` - 14 edges
3. `errorText()` - 11 edges
4. `runGuardrail()` - 11 edges
5. `RunHalt` - 11 edges
6. `diffLoopState()` - 9 edges
7. `LangraphProcess` - 8 edges
8. `Memory` - 8 edges
9. `llm()` - 7 edges
10. `askHuman()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `LangraphProcess` --implements--> `Runner`  [EXTRACTED]
  src/adapter/langgraph/langgraph.ts → src/adapter/contract.ts
- `acceptQuery()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `adjustHat()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `loadHatTools()` --calls--> `loadTools()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/tool.ts

## Import Cycles
- None detected.

## Communities (12 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.07
Nodes (21): GuardrailInterrupt, hats, S, state, OrderState, sampleConfig, CallStatus, ControlFlowToolName (+13 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (28): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+20 more)

### Community 3 - "langgraph.ts"
Cohesion: 0.20
Nodes (15): @langchain/langgraph, answered(), routeAfterAcceptQuery(), routeAfterAdjustHat(), routeAfterLlm(), routeAfterLoadHatTools(), routeAfterPostToolGuardrail(), routeAfterPrepareLlm() (+7 more)

### Community 4 - "types.ts"
Cohesion: 0.14
Nodes (18): ModelReply, NodeContext, tokenCost(), ToolCallingModel, checkCallsEligibility(), CheckedCall, config, payTool (+10 more)

### Community 6 - "limits.ts"
Cohesion: 0.33
Nodes (5): repeat(), checkLimits(), RunUsage, usage, Limits

### Community 7 - "nodes.ts"
Cohesion: 0.18
Nodes (24): recursionLimitFor(), acceptQuery(), adjustHat(), callId(), haltCalls(), llm(), loadHatTools(), mergeResults() (+16 more)

### Community 8 - "langgraph.test.ts"
Cohesion: 0.15
Nodes (15): OnStreamFn, generateLangraphProcess(), LangraphProcess, answers(), Biz, collect(), fakeModel(), makeHatConfig() (+7 more)

### Community 9 - "tool.ts"
Cohesion: 0.12
Nodes (18): invokeTools(), errorText(), CallOutcome, failed(), invokeCalls(), json(), LoadedTools, loadTools() (+10 more)

### Community 10 - "flowChange.ts"
Cohesion: 0.20
Nodes (13): ArrayOps, FlowChangeUpdate, Runner, StateChanges, arrayInOut(), beforeAfter(), diffLoopState(), isEmptyChange() (+5 more)

### Community 11 - "prompt.ts"
Cohesion: 0.38
Nodes (5): createSystemPrompt(), PromptState, empty, hats, quests

## Knowledge Gaps
- **73 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+68 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 94 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.ts` to `langgraph.test.ts`, `package.json`, `types.ts`?**
  _High betweenness centrality (0.190) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `types.ts` to `model.ts`, `langgraph.ts`, `nodes.ts`, `langgraph.test.ts`, `tool.ts`, `prompt.ts`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _73 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07394957983193277 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06896551724137931 - nodes in this community are weakly interconnected._
- **Should `types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14130434782608695 - nodes in this community are weakly interconnected._