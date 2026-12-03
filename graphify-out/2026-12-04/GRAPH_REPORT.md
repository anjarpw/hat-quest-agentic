# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 19 files · ~11,806 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 142 nodes · 239 edges · 8 communities (7 shown, 1 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.85)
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
- guardrail.ts
- greet.ts
- tool.test.ts
- langgraph.test.ts

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 14 edges
2. `generateLangraphProcess()` - 12 edges
3. `runGuardrail()` - 9 edges
4. `RunHalt` - 9 edges
5. `AgentConfig` - 9 edges
6. `errorText()` - 7 edges
7. `GuardrailVerdict` - 7 edges
8. `scripts` - 6 edges
9. `HumanDecision` - 6 edges
10. `GuardrailInterrupt` - 5 edges

## Surprising Connections (you probably didn't know these)
- `runTurn()` --calls--> `generateLangraphProcess()`  [EXTRACTED]
  src/adapter/langgraph.test.ts → src/adapter/langgraph.ts
- `generateLangraphProcess()` --calls--> `checkLimits()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/limits.ts
- `EnsuredHats` --references--> `RunHalt`  [EXTRACTED]
  src/helper/hat.ts → src/model.ts
- `LoadedTools` --references--> `RunHalt`  [EXTRACTED]
  src/helper/tool.ts → src/model.ts
- `guardrail()` --calls--> `runGuardrail()`  [EXTRACTED]
  src/adapter/langgraph.ts → src/helper/guardrail.ts

## Import Cycles
- None detected.

## Communities (8 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.12
Nodes (16): checkLimits(), RunUsage, usage, CallStatus, ControlFlowToolName, Guardrails, Hat, InvokedCall (+8 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (28): dependencies, @langchain/core, @langchain/langgraph, description, devDependencies, tsx, @types/node, typescript (+20 more)

### Community 3 - "langgraph.ts"
Cohesion: 0.20
Nodes (17): askHuman(), generateLangraphProcess(), guardrail(), isStringList(), LangraphProcessOptions, ModelReply, errorText(), AskHuman (+9 more)

### Community 5 - "guardrail.ts"
Cohesion: 0.20
Nodes (6): GuardrailInterrupt, hats, S, state, GuardrailVerdict, HumanDecision

### Community 7 - "tool.test.ts"
Cohesion: 0.12
Nodes (8): config, S, state, tool, OrderState, sampleConfig, AgentConfig, Schema

### Community 8 - "langgraph.test.ts"
Cohesion: 0.14
Nodes (14): @langchain/langgraph, answers(), Biz, fakeModel(), makeHatConfig(), makeToolConfig(), picks(), runTurn() (+6 more)

## Knowledge Gaps
- **64 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+59 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 80 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.test.ts` to `package.json`, `langgraph.ts`?**
  _High betweenness centrality (0.270) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `tool.test.ts` to `langgraph.test.ts`, `model.ts`, `langgraph.ts`, `guardrail.ts`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _64 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12280701754385964 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06896551724137931 - nodes in this community are weakly interconnected._
- **Should `tool.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._