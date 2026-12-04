# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 24 files · ~13,673 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 180 nodes · 341 edges · 10 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `340e3f41`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- hat.test.ts
- controlFlow.ts
- langgraph.ts
- limits.ts
- tool.test.ts
- langgraph.test.ts
- prompt.ts

## God Nodes (most connected - your core abstractions)
1. `AgentConfig` - 15 edges
2. `compilerOptions` - 14 edges
3. `errorText()` - 11 edges
4. `runGuardrail()` - 11 edges
5. `RunHalt` - 10 edges
6. `Memory` - 8 edges
7. `checkCallsEligibility()` - 7 edges
8. `mergeStateFromCallResults()` - 7 edges
9. `scripts` - 6 edges
10. `businessTool()` - 6 edges

## Surprising Connections (you probably didn't know these)
- `checkCallsEligibility()` --calls--> `errorText()`  [EXTRACTED]
  src/helper/call.ts → src/helper/error.ts
- `EnsuredHats` --references--> `RunHalt`  [EXTRACTED]
  src/helper/hat.ts → src/model.ts
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `MergeBase` --references--> `Memory`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `MergedState` --references--> `Memory`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts

## Import Cycles
- None detected.

## Communities (10 total, 0 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.09
Nodes (19): ArrayOps, FlowChangeUpdate, Runner, StateChanges, OrderState, sampleConfig, CallStatus, ControlFlowToolName (+11 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (29): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+21 more)

### Community 3 - "hat.test.ts"
Cohesion: 0.17
Nodes (6): GuardrailInterrupt, hats, S, state, GuardrailVerdict, HumanDecision

### Community 4 - "controlFlow.ts"
Cohesion: 0.19
Nodes (12): checkCallsEligibility(), CheckedCall, config, payTool, S, ToolCallReply, checkControlFlow(), CONTROL_FLOW_NAMES (+4 more)

### Community 5 - "langgraph.ts"
Cohesion: 0.17
Nodes (25): askHuman(), LangraphProcess, LangraphProcessOptions, ModelReply, businessTool(), errorText(), AskHuman, checkCallsAfterInvocation() (+17 more)

### Community 6 - "limits.ts"
Cohesion: 0.40
Nodes (4): checkLimits(), RunUsage, usage, Limits

### Community 7 - "tool.test.ts"
Cohesion: 0.25
Nodes (4): config, S, state, tool

### Community 8 - "langgraph.test.ts"
Cohesion: 0.15
Nodes (14): generateLangraphProcess(), answers(), Biz, fakeModel(), makeHatConfig(), makeToolConfig(), picks(), runTurn() (+6 more)

### Community 9 - "prompt.ts"
Cohesion: 0.27
Nodes (8): createSystemPrompt(), PromptState, empty, hats, quests, MergeBase, MergedState, Memory

## Knowledge Gaps
- **78 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+73 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 95 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `package.json` to `langgraph.test.ts`, `langgraph.ts`?**
  _High betweenness centrality (0.242) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `langgraph.ts` to `model.ts`, `hat.test.ts`, `controlFlow.ts`, `tool.test.ts`, `langgraph.test.ts`, `prompt.ts`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _78 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08615384615384615 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._
- **Should `langgraph.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14619883040935672 - nodes in this community are weakly interconnected._