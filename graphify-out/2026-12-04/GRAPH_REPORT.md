# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 31 files · ~15,799 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 230 nodes · 485 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.85)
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

## God Nodes (most connected - your core abstractions)
1. `AgentConfig` - 18 edges
2. `compilerOptions` - 14 edges
3. `errorText()` - 11 edges
4. `runGuardrail()` - 11 edges
5. `RunHalt` - 11 edges
6. `diffLoopState()` - 9 edges
7. `LangraphProcess` - 8 edges
8. `toolInvocation()` - 8 edges
9. `Memory` - 8 edges
10. `llm()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `acceptQuery()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `adjustHat()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `loadHatTools()` --calls--> `loadTools()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/tool.ts
- `llm()` --calls--> `createSystemPrompt()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/prompt.ts

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.08
Nodes (19): GuardrailInterrupt, hats, S, state, OrderState, sampleConfig, CallStatus, ControlFlowToolName (+11 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (28): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+20 more)

### Community 3 - "langgraph.ts"
Cohesion: 0.18
Nodes (17): @langchain/langgraph, recursionLimitFor(), answered(), loadHatTools(), prepareLlm(), repeat(), routeAfterAcceptQuery(), routeAfterAdjustHat() (+9 more)

### Community 4 - "types.ts"
Cohesion: 0.12
Nodes (22): llm(), toolSpecs(), ModelReply, NodeContext, tokenCost(), ToolCallingModel, checkCallsEligibility(), CheckedCall (+14 more)

### Community 6 - "limits.ts"
Cohesion: 0.40
Nodes (4): checkLimits(), RunUsage, usage, Limits

### Community 7 - "nodes.ts"
Cohesion: 0.27
Nodes (16): acceptQuery(), adjustHat(), prepareResponse(), toolInvocation(), askHuman(), businessTool(), AskHuman, checkCallsAfterInvocation() (+8 more)

### Community 8 - "langgraph.test.ts"
Cohesion: 0.13
Nodes (15): OnStreamFn, Runner, generateLangraphProcess(), LangraphProcess, answers(), Biz, collect(), fakeModel() (+7 more)

### Community 9 - "tool.ts"
Cohesion: 0.09
Nodes (22): createSystemPrompt(), PromptState, empty, hats, quests, CallOutcome, failed(), json() (+14 more)

### Community 10 - "flowChange.ts"
Cohesion: 0.27
Nodes (12): ArrayOps, FlowChangeUpdate, StateChanges, arrayInOut(), beforeAfter(), diffLoopState(), isEmptyChange(), LoopSnapshot (+4 more)

## Knowledge Gaps
- **73 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+68 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 94 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.ts` to `langgraph.test.ts`, `package.json`, `types.ts`?**
  _High betweenness centrality (0.194) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `types.ts` to `model.ts`, `langgraph.ts`, `nodes.ts`, `langgraph.test.ts`, `tool.ts`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _73 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07765151515151515 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06896551724137931 - nodes in this community are weakly interconnected._
- **Should `types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11576354679802955 - nodes in this community are weakly interconnected._