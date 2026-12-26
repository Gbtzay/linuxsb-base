import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const sourceUrl = 'https://linux.sb/app/assets/plugins.js?v=090102f08615'
const sha256 = '090102f086158cb44f908f01ed193584c6e2f77f5d02471b790e651ad8eda307'
const bytes = process.argv[2] ? readFileSync(process.argv[2]) : Buffer.from(readFileSync(0, 'utf8'), 'base64')
if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Expected the public asset ${sourceUrl}`)
const source = bytes.toString('utf8').replace(/\r\n/g, '\n')

function slice(text, start, end) {
  const from = text.indexOf(start)
  const to = text.indexOf(end, from + start.length)
  if (from < 0 || to < 0) throw new Error(`Missing fixture boundaries ${start} / ${end}`)
  return text.slice(from, to)
}

const editor = slice(source, '/* nb_editor */', '/* node */')
const scale = slice(editor, '    var scaledImageSelector', '        renderMath(node);')
const observer = slice(editor, '    scan(document);\n    if (document.body && window.MutationObserver)', '}());')
const parts = [
  `/* Public browser fixture from ${sourceUrl}, SHA-256 ${sha256}.`,
  '   Modules are unchanged apart from line endings. nb_editor retains its image load, scan and mutation paths only. */',
  slice(source, '/* invite_relay */', '/* jubaopen */'),
  slice(source, '/* direct_messages */', '/* dog_logic */'),
  slice(source, '/* post_random_rewards */', '/* post_signature */'),
  '(function () {', scale + '    };', observer + '}());',
]
writeFileSync(new URL('./native-topic-readers.js', import.meta.url), parts.join('\n') + '\n')
