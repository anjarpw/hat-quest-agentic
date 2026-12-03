# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 25 files · ~13,018 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 163 nodes · 291 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9848782d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- langgraph.ts
- call.ts
- guardrail.ts
- greet.ts
- tool.test.ts
- langgraph.test.ts
- prompt.ts
- limits.ts

## God Nodes (most connected - your core abstractions)
1. `generateLangraphProcess()` - 14 edges
2. `compilerOptions` - 14 edges
3. `AgentConfig` - 13 edges
4. `errorText()` - 9 edges
5. `runGuardrail()` - 9 edges
6. `RunHalt` - 9 edges
7. `checkCalls()` - 7 edges
8. `GuardrailVerdict` - 7 edges
9. `scripts` - 6 edges
10. `createControlFlowSpecs()` - 6 edges

## Surprising Connections (you probably didn't know these)
- `runTurn()` --calls--> `generateLangraphProcess()`  [EXTRACTED]
  src/adapter/langgraph.test.ts → src/adapter/langgraph.ts
- `guardrail()` --calls--> `runGuardrail()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/guardrail.ts
- `generateLangraphProcess()` --calls--> `checkCalls()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/call.ts
- `generateLangraphProcess()` --calls--> `createControlFlowSpecs()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/controlFlow.ts
- `generateLangraphProcess()` --calls--> `checkLimits()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/limits.ts

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.11
Nodes (16): OrderState, sampleConfig, AgentConfig, CallStatus, ControlFlowToolName, Guardrails, Hat, InvokedCall (+8 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (28): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+20 more)

### Community 3 - "langgraph.ts"
Cohesion: 0.23
Nodes (11): askHuman(), generateLangraphProcess(), guardrail(), LangraphProcessOptions, ModelReply, ToolCallingModel, errorText(), ensureHats() (+3 more)

### Community 4 - "call.ts"
Cohesion: 0.21
Nodes (11): checkCalls(), CheckedCall, config, payTool, S, ToolCallReply, checkControlFlow(), createControlFlowSpecs() (+3 more)

### Community 5 - "guardrail.ts"
Cohesion: 0.16
Nodes (12): AskHuman, GuardrailInterrupt, runGuardrail(), EnsuredHats, hats, S, state, handleQuery() (+4 more)

### Community 7 - "tool.test.ts"
Cohesion: 0.25
Nodes (4): config, S, state, tool

### Community 8 - "langgraph.test.ts"
Cohesion: 0.17
Nodes (12): @langchain/langgraph, answers(), Biz, fakeModel(), makeHatConfig(), makeToolConfig(), picks(), runTurn() (+4 more)

### Community 9 - "prompt.ts"
Cohesion: 0.36
Nodes (6): createSystemPrompt(), PromptState, empty, hats, quests, Memory

### Community 10 - "limits.ts"
Cohesion: 0.40
Nodes (4): checkLimits(), RunUsage, usage, Limits

## Knowledge Gaps
- **73 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+68 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 89 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.test.ts` to `package.json`, `langgraph.ts`?**
  _High betweenness centrality (0.251) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `model.ts` to `langgraph.ts`, `call.ts`, `guardrail.ts`, `tool.test.ts`, `langgraph.test.ts`, `prompt.ts`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _73 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10952380952380952 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06896551724137931 - nodes in this community are weakly interconnected._