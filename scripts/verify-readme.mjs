import fs from 'node:fs';

const readme = fs.readFileSync('README.md', 'utf8');
const example = fs.readFileSync('.env.example', 'utf8');

const required = [
  ['README.md', readme, 'SCRUPLE_RPC_URL'],
  ['README.md', readme, 'SCRUPLE_COOKIE_FILE'],
  ['README.md', readme, '--txindex'],
  ['README.md', readme, 'npm run dev'],
  ['README.md', readme, 'npm run build'],
  ['README.md', readme, 'PORT'],
  ['README.md', readme, 'cookie'],
  ['README.md', readme, 'xsl1:'],
  ['README.md', readme, 'xsl2:'],
  ['README.md', readme, '100,000,000 grains'],
  ['README.md', readme, 'get_headers'],
  ['README.md', readme, 'address_history'],
  ['.env.example', example, 'SCRUPLE_RPC_URL'],
  ['.env.example', example, 'SCRUPLE_COOKIE_FILE']
];

for (const [file, contents, needle] of required) {
  if (!contents.includes(needle)) {
    console.error(`readme verification failed: ${file} does not mention ${JSON.stringify(needle)}`);
    process.exit(1);
  }
}

console.log('readme verification passed');
