// What each agent tool reads, as data. One row per tool. Every fact names its source page and whether that page was
// read and states the fact (verified: true) or only a search snippet said it (verified: false). When a tool's docs
// change, edit its row here; check.mjs and sync.mjs read nothing else about tools.
//
// skills.roots          project folders the tool scans for <name>/SKILL.md, relative to the folder it starts in
// skills.depth          how deep below a root a SKILL.md may sit (1 = direct child only)
// skills.followsSymlinks true, false, or null (not documented)
// skills.outsideGit     'ok' (works in a plain folder), 'none' (project skills need a git root), 'unknown'
// commands.kind         'native' (reads .claude/commands), 'adapter' (needs a generated file), 'skills' (types the skill name)
// rules.reads           the file names the tool reads at the project root, in its own order
// rules.shadowedBy      files that, when present, replace AGENTS.md for that tool
// budget.listChars      most characters of skill names and descriptions the tool lists, when documented

const S = {
  CC1: 'https://code.claude.com/docs/en/skills',
  CX1: 'https://learn.chatgpt.com/docs/build-skills',
  CX2: 'https://learn.chatgpt.com/docs/agent-configuration/agents-md',
  CX3: 'https://learn.chatgpt.com/docs/hooks',
  CX6: 'https://developers.openai.com/codex/custom-prompts',
  GM1: 'https://geminicli.com/docs/cli/skills/',
  GM2: 'https://geminicli.com/docs/cli/custom-commands/',
  GM3: 'https://geminicli.com/docs/reference/configuration/',
  GM4: 'https://geminicli.com/docs/hooks/reference/',
  AG1: 'https://antigravity.google/docs/customization-discovery/',
  AG2: 'https://antigravity.google/docs/skills',
  AG3: 'https://antigravity.google/docs/rules',
  AG4: 'https://antigravity.google/docs/hooks/',
  CU1: 'https://cursor.com/docs/skills',
  CU2: 'https://cursor.com/docs/rules',
  CU3: 'https://cursor.com/docs/hooks',
  CU4: 'https://cursor.com/docs/context/commands',
  OC1: 'https://opencode.ai/docs/skills',
  OC2: 'https://opencode.ai/docs/rules/',
  OC3: 'https://opencode.ai/docs/commands/',
  HE1: 'https://hermes-agent.nousresearch.com/docs/user-guide/features/skills',
  HE2: 'https://hermes-agent.nousresearch.com/docs/user-guide/features/context-files',
  HE3: 'https://hermes-agent.nousresearch.com/docs/user-guide/features/hooks',
  GH1: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills',
  GH2: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions',
  GH3: 'https://docs.github.com/en/copilot/reference/hooks-reference',
};

export const SOURCES = S;

export const TOOLS = [
  {
    id: 'claude-code', label: 'Claude Code',
    skills: { roots: ['.claude/skills'], userRoots: ['~/.claude/skills'], depth: 1, followsSymlinks: true, outsideGit: 'ok', source: S.CC1, verified: true },
    commands: { kind: 'native', dir: '.claude/commands', source: S.CC1, verified: true },
    rules: { reads: ['CLAUDE.md'], importsAgents: true, shadowedBy: [], source: 'observed in Claude Code, not a documentation page', verified: true },
    hooks: { where: '.claude/settings.json', source: 'observed in Claude Code, not a documentation page', verified: true },
  },
  {
    id: 'codex', label: 'Codex',
    skills: { roots: ['.agents/skills'], userRoots: ['~/.agents/skills'], depth: 1, followsSymlinks: true, outsideGit: 'ok', source: S.CX1, verified: true },
    commands: { kind: 'skills', invoke: '$<skill>', note: 'custom prompts are deprecated in favour of skills', source: S.CX6, verified: false },
    rules: { reads: ['AGENTS.override.md', 'AGENTS.md'], shadowedBy: ['AGENTS.override.md'], maxBytes: 32768, source: S.CX2, verified: true },
    hooks: { where: '.codex/hooks.json or ~/.codex/hooks.json', input: 'tool_name Bash, tool_input.command, cwd; prompt', block: 'exit 2 + stderr', source: S.CX3, verified: true },
    budget: { listChars: 8000, note: '2% of the context window; 8,000 characters when the window is unknown', source: S.CX1, verified: true },
  },
  {
    id: 'gemini-cli', label: 'Gemini CLI',
    skills: { roots: ['.agents/skills', '.gemini/skills'], userRoots: ['~/.agents/skills', '~/.gemini/skills'], depth: 1, depthVerified: false, followsSymlinks: null, outsideGit: 'ok', source: S.GM1, verified: true },
    commands: { kind: 'adapter', format: 'gemini-toml', dir: '.gemini/commands', ext: '.toml', args: '{{args}}', source: S.GM2, verified: true },
    rules: { reads: ['GEMINI.md'], setting: { file: '.gemini/settings.json', key: 'context.fileName' }, shadowedBy: [], source: S.GM3, verified: true },
    hooks: { where: '.gemini/settings.json hooks', input: 'tool_name run_shell_command, tool_input', block: 'exit 2 + stderr', source: S.GM4, verified: true },
  },
  {
    id: 'antigravity', label: 'Antigravity',
    skills: { roots: ['.agents/skills', '.agent/skills'], userRoots: ['~/.gemini/config/skills'], depth: 1, followsSymlinks: null, outsideGit: 'ok', source: S.AG1, verified: true },
    commands: { kind: 'skills', invoke: '/<skill>', note: 'the CLI makes each skill a slash command', source: S.AG2, verified: true },
    rules: { reads: ['AGENTS.md', 'GEMINI.md'], shadowedBy: [], maxBytes: 24000, source: S.AG3, verified: true },
    hooks: { where: '.agents/hooks.json', input: 'toolCall.name run_command, toolCall.args.CommandLine', block: 'JSON decision deny', source: S.AG4, verified: true },
  },
  {
    id: 'cursor', label: 'Cursor',
    skills: { roots: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'], userRoots: ['~/.agents/skills', '~/.cursor/skills', '~/.claude/skills', '~/.codex/skills'], depth: 1, depthVerified: false, followsSymlinks: null, outsideGit: 'ok', source: S.CU1, verified: true },
    commands: { kind: 'skills', invoke: '/<skill>', note: '.cursor/commands is being migrated to skills', source: S.CU4, verified: true },
    rules: { reads: ['AGENTS.md'], shadowedBy: [], source: S.CU2, verified: true },
    hooks: { where: '.cursor/hooks.json', input: 'command, cwd', block: 'exit 2 or permission deny', source: S.CU3, verified: true },
  },
  {
    id: 'opencode', label: 'OpenCode',
    skills: { roots: ['.claude/skills', '.agents/skills', '.opencode/skills'], userRoots: ['~/.claude/skills', '~/.agents/skills', '~/.config/opencode/skills'], depth: 6, followsSymlinks: null, outsideGit: 'ok', source: S.OC1, verified: true },
    commands: { kind: 'adapter', format: 'opencode-md', dir: '.opencode/commands', ext: '.md', args: '$ARGUMENTS', source: S.OC3, verified: true },
    rules: { reads: ['AGENTS.md', 'CLAUDE.md'], shadowedBy: [], source: S.OC2, verified: true },
    hooks: { where: 'JS plugins', source: 'https://opencode.ai/docs/agents/', verified: false },
  },
  {
    id: 'hermes', label: 'Hermes Agent',
    skills: { roots: ['.hermes/skills', '.agents/skills'], userRoots: ['~/.hermes/skills'], depth: 1, depthVerified: false, followsSymlinks: null, outsideGit: 'none', userSetting: 'skills.external_dirs in ~/.hermes/config.yaml', source: S.HE1, verified: true },
    commands: { kind: 'skills', invoke: '/<skill>', note: 'every skill is a slash command', source: S.HE1, verified: true },
    rules: { reads: ['.hermes.md', 'HERMES.md', 'AGENTS.override.md', 'AGENTS.md', 'CLAUDE.md'], shadowedBy: ['.hermes.md', 'HERMES.md', 'AGENTS.override.md'], source: S.HE2, verified: true },
    hooks: { where: 'hooks: in ~/.hermes/config.yaml', input: 'tool_name terminal, tool_input.command', block: 'exit 2 (pre_tool_call only)', source: S.HE3, verified: true },
  },
  {
    id: 'copilot-cli', label: 'Copilot CLI',
    skills: { roots: ['.github/skills', '.agents/skills', '.claude/skills'], userRoots: ['~/.copilot/skills', '~/.agents/skills'], depth: 1, depthVerified: false, followsSymlinks: null, outsideGit: 'unknown', source: S.GH1, verified: true },
    commands: { kind: 'skills', invoke: '/<skill>', source: S.GH1, verified: true },
    rules: { reads: ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'], shadowedBy: [], source: S.GH2, verified: true },
    hooks: { where: '.github/hooks/*.json', input: 'toolName, toolArgs (type differs between pages)', block: 'decision deny', source: S.GH3, verified: false },
  },
];

export function toolById(id) {
  return TOOLS.find((tool) => tool.id === id);
}
