# Graph Report - hat-quest-agentic  (2026-12-04)

## Corpus Check
- 6 files · ~1,648 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 69 nodes · 69 edges · 7 communities (6 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- compilerOptions
- model.ts
- package.json
- index.ts
- scripts
- devDependencies
- greet.ts

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 14 edges
2. `scripts` - 6 edges
3. `Schema` - 3 edges
4. `engines` - 2 edges
5. `greet()` - 2 edges
6. `ToolCall` - 2 edges
7. `InvokedCall` - 2 edges
8. `AgentConfig` - 2 edges
9. `main` - 1 edges
10. `types` - 1 edges

## Surprising Connections (you probably didn't know these)
- None detected - all connections are within the same source files.

## Import Cycles
- None detected.

## Communities (7 total, 1 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, declaration, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, noUncheckedIndexedAccess, outDir (+8 more)

### Community 1 - "model.ts"
Cohesion: 0.13
Nodes (15): BusinessProcessTool, CallStatus, ControlFlowToolName, Guardrails, GuardrailVerdict, Hat, InvokedCall, Limits (+7 more)

### Community 2 - "package.json"
Cohesion: 0.13
Nodes (14): description, engines, node, exports, files, license, main, name (+6 more)

### Community 3 - "index.ts"
Cohesion: 0.25
Nodes (4): OrderState, sampleConfig, AgentConfig, Schema

### Community 4 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, clean, dev, test, typecheck

### Community 5 - "devDependencies"
Cohesion: 0.50
Nodes (4): devDependencies, tsx, @types/node, typescript

## Knowledge Gaps
- **51 isolated node(s):** `name`, `version`, `description`, `type`, `main` (+46 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 54 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._
- **Why does `devDependencies` connect `devDependencies` to `package.json`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _51 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Should `model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._