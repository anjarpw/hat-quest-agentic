# Graph Report - hat-quest-agentic  (2026-12-05)

## Corpus Check
- 37 files · ~21,407 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 343 nodes · 724 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 14 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b337b402`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- limits.ts
- Memory
- Channel
- config.ts
- nodes.ts
- langgraph.ts
- tool.test.ts
- Demo: the FamilyMart cashier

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
- `acceptQuery()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `adjustHat()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `llm()` --calls--> `createSystemPrompt()`  [EXTRACTED]
  src/adapter/langgraph/nodes.ts → src/helper/prompt.ts
- `preToolGuardrail()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts
- `postToolGuardrail()` --indirect_call--> `askHuman()`  [INFERRED]
  src/adapter/langgraph/nodes.ts → src/adapter/langgraph/types.ts

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.07
Nodes (27): Config, HatSpec, QuestSpec, CashierState, full(), initial, mcpTools, noArgs (+19 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (30): dependencies, @langchain/core, @langchain/langgraph, @langchain/ollama, description, devDependencies, tsx, @types/node (+22 more)

### Community 3 - "limits.ts"
Cohesion: 0.40
Nodes (4): repeat(), checkLimits(), RunUsage, usage

### Community 4 - "Memory"
Cohesion: 0.27
Nodes (8): createSystemPrompt(), PromptState, empty, hats, quests, MergeBase, MergedState, Memory

### Community 6 - "config.ts"
Cohesion: 0.06
Nodes (40): @langchain/ollama, cashArgs, cashJson, counterContext(), familyMartConfig(), martTool(), martTools(), noArgs (+32 more)

### Community 7 - "nodes.ts"
Cohesion: 0.07
Nodes (54): acceptQuery(), adjustHat(), callId(), haltCalls(), invokeTools(), llm(), loadHatTools(), mergeResults() (+46 more)

### Community 8 - "langgraph.ts"
Cohesion: 0.06
Nodes (46): @langchain/langgraph, ArrayOps, FlowChangeUpdate, OnStreamFn, Runner, StateChanges, arrayInOut(), beforeAfter() (+38 more)

### Community 9 - "tool.test.ts"
Cohesion: 0.25
Nodes (4): config, S, state, tool

### Community 10 - "Demo: the FamilyMart cashier"
Cohesion: 0.17
Nodes (11): Demo: the FamilyMart cashier, Example activity log, How the agent uses it, Payment, Preparing a coffee (one cup per call), Preparing food (one unit per call), Rules, Scanning (+3 more)

## Knowledge Gaps
- **103 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+98 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 136 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@langchain/langgraph` connect `langgraph.ts` to `package.json`, `nodes.ts`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Why does `AgentConfig` connect `nodes.ts` to `model.ts`, `Memory`, `config.ts`, `langgraph.ts`, `tool.test.ts`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _103 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._
- **Should `config.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06105834464043419 - nodes in this community are weakly interconnected._