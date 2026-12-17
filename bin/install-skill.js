#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const pkg = require('../package.json');

const SKILL_NAME = 'wifi-client-visibility';
const sourceDir = path.join(__dirname, '..', 'skills', SKILL_NAME);

const TARGET_ROOTS = {
  agents: path.join(os.homedir(), '.agents', 'skills'),
  codex: path.join(os.homedir(), '.agents', 'skills'),
  claude: path.join(os.homedir(), '.claude', 'skills'),
  opencode: path.join(os.homedir(), '.config', 'opencode', 'skills'),
};

function usage() {
  console.log(`lm90-mifi-skill v${pkg.version}

Install the wifi-client-visibility agent skill.

Usage:
  lm90-mifi-skill install [options]
  lm90-mifi-skill [options]

Options:
  --target <agents|codex|claude|opencode>  Target skills root (default: agents)
  --dir <skills-root>                     Explicit skills root directory
  --force                                 Overwrite an existing installation
  -h, --help                              Show this help
  -v, --version                           Show version

Default target roots:
  agents/codex : ~/.agents/skills
  claude       : ~/.claude/skills
  opencode     : ~/.config/opencode/skills

The skill is copied to <skills-root>/${SKILL_NAME}/.
If the target already exists and --force is not given, the installer
updates it only when it looks like a previous copy of this skill
(contains SKILL.md with name: wifi-client-visibility).
`);
}

function expandHome(p) {
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function rmrf(p) {
  if (fs.rmSync) {
    fs.rmSync(p, { recursive: true, force: true });
  } else if (fs.existsSync(p)) {
    fs.rmdirSync(p, { recursive: true });
  }
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      fs.copyFileSync(s, d);
    }
  }
}

function parseArgs(argv) {
  const args = argv.slice();
  if (args[0] === 'install') args.shift();

  const opts = { target: 'agents', dir: null, force: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') {
      usage();
      process.exit(0);
    } else if (a === '-v' || a === '--version') {
      console.log(pkg.version);
      process.exit(0);
    } else if (a === '--force') {
      opts.force = true;
    } else if (a === '--target') {
      opts.target = args[++i];
      if (!opts.target) {
        console.error('error: --target requires a value');
        process.exit(2);
      }
    } else if (a.startsWith('--target=')) {
      opts.target = a.slice('--target='.length);
    } else if (a === '--dir') {
      opts.dir = args[++i];
      if (!opts.dir) {
        console.error('error: --dir requires a value');
        process.exit(2);
      }
    } else if (a.startsWith('--dir=')) {
      opts.dir = a.slice('--dir='.length);
    } else {
      console.error(`error: unknown argument: ${a}`);
      console.error('Run with --help for usage.');
      process.exit(2);
    }
  }
  return opts;
}

function looksLikeOurSkill(dest) {
  const md = path.join(dest, 'SKILL.md');
  if (!fs.existsSync(md)) return false;
  try {
    const text = fs.readFileSync(md, 'utf8');
    return /^name:\s*wifi-client-visibility\s*$/m.test(text);
  } catch (_) {
    return false;
  }
}

function main() {
  if (!fs.existsSync(sourceDir)) {
    console.error(`error: bundled skill not found: ${sourceDir}`);
    process.exit(1);
  }

  const opts = parseArgs(process.argv.slice(2));
  let skillsRoot;
  if (opts.dir) {
    skillsRoot = path.resolve(expandHome(opts.dir));
  } else {
    skillsRoot = TARGET_ROOTS[opts.target];
    if (!skillsRoot) {
      console.error(`error: unknown target "${opts.target}" (use agents|codex|claude|opencode)`);
      process.exit(2);
    }
  }

  const dest = path.join(skillsRoot, SKILL_NAME);
  const existed = fs.existsSync(dest);
  if (existed && !opts.force && !looksLikeOurSkill(dest)) {
    console.error(`error: ${dest} already exists and does not look like ${SKILL_NAME}.`);
    console.error('Use --force to overwrite, or choose another --dir/--target.');
    process.exit(3);
  }

  fs.mkdirSync(skillsRoot, { recursive: true });
  if (existed) rmrf(dest);
  copyDir(sourceDir, dest);

  console.log(`${existed ? 'Updated' : 'Installed'} ${SKILL_NAME} v${pkg.version}`);
  console.log(`  -> ${dest}`);
  console.log('');
  console.log('Use it in OpenCode / Codex, for example:');
  console.log('  用 wifi-client-visibility 排查设备在路由器/MiFi 终端列表不显示的问题');
}

main();
