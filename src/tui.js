
export const ESC = '\x1b[';
export const RESET = '\x1b[0m';


export const ansi = {
  reset:       '\x1b[0m',
  bold:        '\x1b[1m',
  dim:         '\x1b[2m',
  italic:      '\x1b[3m',
  underline:   '\x1b[4m',
  hidden:      '\x1b[8m',
  strike:      '\x1b[9m',

  black:       '\x1b[30m',
  red:         '\x1b[31m',
  green:       '\x1b[32m',
  yellow:      '\x1b[33m',
  blue:        '\x1b[34m',
  magenta:     '\x1b[35m',
  cyan:        '\x1b[36m',
  white:       '\x1b[37m',
  gray:        '\x1b[90m',

  bgBlack:     '\x1b[40m',
  bgRed:       '\x1b[41m',
  bgGreen:     '\x1b[42m',
  bgBlue:      '\x1b[44m',
  bgMagenta:   '\x1b[45m',
  bgCyan:      '\x1b[46m',

  purple:      '\x1b[38;5;99m',
  purpleBg:    '\x1b[48;5;99m',
  blurple:     '\x1b[38;5;105m',
  blurpleBg:   '\x1b[48;5;105m',
  softGray:    '\x1b[38;5;245m',
  darkGray:    '\x1b[38;5;238m',
  brightGreen: '\x1b[38;5;83m',
  brightYellow:'\x1b[38;5;226m',
  orange:      '\x1b[38;5;208m',
};


export const c = {
  bold:    s => `${ansi.bold}${s}${ansi.reset}`,
  dim:     s => `${ansi.dim}${s}${ansi.reset}`,
  green:   s => `${ansi.brightGreen}${s}${ansi.reset}`,
  yellow:  s => `${ansi.brightYellow}${s}${ansi.reset}`,
  red:     s => `${ansi.red}${s}${ansi.reset}`,
  cyan:    s => `${ansi.cyan}${s}${ansi.reset}`,
  gray:    s => `${ansi.softGray}${s}${ansi.reset}`,
  purple:  s => `${ansi.purple}${s}${ansi.reset}`,
  blurple: s => `${ansi.blurple}${s}${ansi.reset}`,
  orange:  s => `${ansi.orange}${s}${ansi.reset}`,
  white:   s => `${ansi.white}${s}${ansi.reset}`,
};


export const cursor = {
  up:       n => `${ESC}${n}A`,
  down:     n => `${ESC}${n}B`,
  right:    n => `${ESC}${n}C`,
  left:     n => `${ESC}${n}D`,
  col:      n => `${ESC}${n}G`,
  to:       (r,col) => `${ESC}${r};${col}H`,
  hide:     () => process.stdout.write('\x1b[?25l'),
  show:     () => process.stdout.write('\x1b[?25h'),
  save:     () => process.stdout.write('\x1b7'),
  restore:  () => process.stdout.write('\x1b8'),
};

export const screen = {
  clear:    () => process.stdout.write('\x1b[2J\x1b[H'),
  clearLine:() => process.stdout.write('\x1b[2K\r'),
  width:    () => process.stdout.columns || 80,
};


export const altScreen = {
  enter: () => process.stdout.write('\x1b[?1049h'),
  leave: () => process.stdout.write('\x1b[?1049l'),
};

export function write(s) { process.stdout.write(s); }
export function writeln(s = '') { process.stdout.write(s + '\n'); }


const BOX = {
  tl: '╭', tr: '╮', bl: '╰', br: '╯',
  h: '─', v: '│',
  ml: '├', mr: '┤',
};

export function box(lines, { width, title, color = ansi.blurple } = {}) {
  const W = width || screen.width() - 4;
  const inner = W - 2;

  const pad = (s, len) => {
    const vis = stripAnsi(s);
    const extra = len - vis.length;
    return s + ' '.repeat(Math.max(0, extra));
  };

  const top = title
    ? `${color}${BOX.tl}${BOX.h} ${ansi.bold}${title}${ansi.reset}${color} ${BOX.h.repeat(Math.max(0, inner - title.length - 2))}${BOX.tr}${ansi.reset}`
    : `${color}${BOX.tl}${BOX.h.repeat(inner)}${BOX.tr}${ansi.reset}`;

  const bottom = `${color}${BOX.bl}${BOX.h.repeat(inner)}${BOX.br}${ansi.reset}`;

  const rows = lines.map(line => {
    const vis = stripAnsi(line);
    const extra = inner - 2 - vis.length;
    return `${color}${BOX.v}${ansi.reset} ${line}${' '.repeat(Math.max(0, extra))} ${color}${BOX.v}${ansi.reset}`;
  });

  return [top, ...rows, bottom].join('\n');
}

export function boxLines(contentLines, { width, title, color = ansi.blurple } = {}) {
  const inner = width - 2;
  const contentW = inner - 2;

  const titleVis = title ? stripAnsi(title).length : 0;
  const topFill = Math.max(0, inner - titleVis - 3);
  const top = title
    ? `${color}${BOX.tl}${BOX.h} ${ansi.bold}${title}${ansi.reset}${color} ${BOX.h.repeat(topFill)}${BOX.tr}${ansi.reset}`
    : `${color}${BOX.tl}${BOX.h.repeat(inner)}${BOX.tr}${ansi.reset}`;

  const bottom = `${color}${BOX.bl}${BOX.h.repeat(inner)}${BOX.br}${ansi.reset}`;

  const rows = contentLines.map(line => {
    const tl = truncLine(line, contentW);
    const visLen = stripAnsi(tl).length;
    const pad = Math.max(0, contentW - visLen);
    return `${color}${BOX.v}${ansi.reset} ${tl}${' '.repeat(pad)} ${color}${BOX.v}${ansi.reset}`;
  });

  return [top, ...rows, bottom];
}

export function divider(label, { color = ansi.blurple } = {}) {
  const W = screen.width() - 4;
  if (label) {
    const side = Math.floor((W - label.length - 2) / 2);
    return `${color}${BOX.h.repeat(side)} ${ansi.reset}${ansi.bold}${label}${ansi.reset}${color} ${BOX.h.repeat(W - side - label.length - 2)}${ansi.reset}`;
  }
  return `${color}${BOX.h.repeat(W)}${ansi.reset}`;
}


export function progressBar(value, total, { width = 30, color = ansi.brightGreen } = {}) {
  const pct = Math.min(1, value / total);
  const filled = Math.round(pct * width);
  const empty = width - filled;
  const bar = `${color}${'█'.repeat(filled)}${ansi.reset}${ansi.darkGray}${'░'.repeat(empty)}${ansi.reset}`;
  const pctStr = `${Math.floor(pct * 100)}%`.padStart(4);
  return `${bar} ${c.gray(pctStr)}`;
}


const SPINNER_FRAMES = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];

export class Spinner {
  constructor(label = '') {
    this.label = label;
    this.frame = 0;
    this.timer = null;
    this._line = '';
  }

  start() {
    cursor.hide();
    this.timer = setInterval(() => this._render(), 80);
    this._render();
    return this;
  }

  _render() {
    const f = `${ansi.blurple}${SPINNER_FRAMES[this.frame % SPINNER_FRAMES.length]}${ansi.reset}`;
    screen.clearLine();
    write(`  ${f} ${c.gray(this.label)}`);
    this.frame++;
  }

  update(label) { this.label = label; }

  stop(finalMsg = '') {
    clearInterval(this.timer);
    screen.clearLine();
    if (finalMsg) writeln(finalMsg);
    cursor.show();
  }
}


export function stripAnsi(str) {
  return String(str).replace(/\x1b\[[0-9;]*[mGKHABCDJsuhl]/g, '').replace(/\x1b[78]/g, '');
}


export function truncLine(str, maxWidth) {
  const s = String(str);
  let vis = 0;
  let i = 0;
  while (i < s.length) {
    if (s[i] === '\x1b') {
      if (i + 1 < s.length && s[i + 1] === '[') {
        let j = i + 2;
        while (j < s.length && ((s[j] >= '0' && s[j] <= '9') || s[j] === ';')) j++;
        if (j < s.length) j++;
        i = j;
        continue;
      }
      if (i + 1 < s.length && (s[i + 1] === '7' || s[i + 1] === '8')) {
        i += 2;
        continue;
      }
    }
    if (vis >= maxWidth) return s.slice(0, i) + '\x1b[0m';
    vis++;
    i++;
  }
  return s;
}


export function badge(text, bg = ansi.blurpleBg) {
  return `${bg}${ansi.white}${ansi.bold} ${text} ${ansi.reset}`;
}


export const icon = {
  ok:      () => `${ansi.brightGreen}✓${ansi.reset}`,
  err:     () => `${ansi.red}✗${ansi.reset}`,
  warn:    () => `${ansi.brightYellow}⚠${ansi.reset}`,
  info:    () => `${ansi.blurple}◆${ansi.reset}`,
  arrow:   () => `${ansi.softGray}›${ansi.reset}`,
  bullet:  () => `${ansi.blurple}•${ansi.reset}`,
  clock:   () => `${ansi.brightYellow}◷${ansi.reset}`,
  trophy:  () => `${ansi.brightGreen}★${ansi.reset}`,
  game:    () => `${ansi.blurple}⬡${ansi.reset}`,
};
