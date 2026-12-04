# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 29 files · ~14,544 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 207 nodes · 441 edges · 10 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 10 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `340e3f41`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- langgraph.ts
- controlFlow.ts
- nodes.ts
- limits.ts
- types.ts
- langgraph.test.ts
- tool.ts

## God Nodes (most connected - your core abstractions)
1. `AgentConfig` - 18 edges
2. `compilerOptions` - 14 edges
3. `errorText()` - 11 edges
4. `runGuardrail()` - 11 edges
5. `RunHalt` - 11 edges
6. `toolInvocation()` - 8 edges
7. `Memory` - 8 edges
8. `llm()` - 7 edges
9. `checkCallsEligibility()` - 7 edges
10. `mergeStateFromCallResults()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `runTurn()` --calls--> `generateLangraphProcess()`  [EXTRACTED]
  src/adapter/langgraph/langgraph.test.ts → src/adapter/langgraph/langgraph.ts
- `acceptQuery()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `adjustHat()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `llm()` --calls--> `createSystemPrompt()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/prompt.ts

## Import Cycles
- None detected.

## Communities (10 total, 0 thin omitted)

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
Cohesion: 0.13
Nodes (23): @langchain/langgraph, ArrayOps, FlowChangeUpdate, RunHandle, Runner, StateChanges, generateLangraphProcess(), LangraphProcess (+15 more)

### Community 4 - "controlFlow.ts"
Cohesion: 0.17
Nodes (14): llm(), toolSpecs(), checkCallsEligibility(), CheckedCall, config, payTool, S, checkControlFlow() (+6 more)

### Community 5 - "nodes.ts"
Cohesion: 0.27
Nodes (16): acceptQuery(), adjustHat(), prepareResponse(), toolInvocation(), askHuman(), businessTool(), AskHuman, checkCallsAfterInvocation() (+8 more)

### Community 6 - "limits.ts"
Cohesion: 0.40
Nodes (4): checkLimits(), RunUsage, usage, Limits

### Community 7 - "types.ts"
Cohesion: 0.13
Nodes (12): LangraphProcessOptions, ModelReply, NodeContext, tokenCost(), ToolCallingModel, ToolCallReply, config, S (+4 more)

### Community 8 - "langgraph.test.ts"
Cohesion: 0.18
Nodes (11): answers(), Biz, fakeModel(), makeHatConfig(), makeToolConfig(), picks(), runTurn(), S (+3 more)

### Community 9 - "tool.ts"
Cohesion: 0.15
Nodes (16): createSystemPrompt(), PromptState, empty, hats, quests, CallOutcome, failed(), json() (+8 more)

## Knowledge Gaps
- **73 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+68 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 89 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.ts` to `langgraph.test.ts`, `package.json`, `types.ts`?**
  _High betweenness centrality (0.221) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `types.ts` to `model.ts`, `langgraph.ts`, `controlFlow.ts`, `nodes.ts`, `langgraph.test.ts`, `tool.ts`?**
  _High betweenness centrality (0.083) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _73 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07765151515151515 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06896551724137931 - nodes in this community are weakly interconnected._
- **Should `langgraph.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1310344827586207 - nodes in this community are weakly interconnected._