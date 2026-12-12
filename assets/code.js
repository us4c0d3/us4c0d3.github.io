// Keep presentation outside <code> so selection and Copy both use the source.
const languageNames = {
  yml: 'YAML', yaml: 'YAML', tf: 'Terraform', terraform: 'Terraform', hcl: 'HCL',
  js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript',
  sh: 'Shell', bash: 'Bash', json: 'JSON', html: 'HTML', css: 'CSS', sql: 'SQL',
  plaintext: 'Text', text: 'Text', dockerfile: 'Dockerfile', nginx: 'Nginx'
};

async function copySource(code) {
  try {
    await navigator.clipboard.writeText(code.textContent);
  } catch {
    // If clipboard access is blocked, leave only the code selected for manual copy.
    const selection = window.getSelection();
    selection.selectAllChildren(code);
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
    selection.removeAllRanges();
  }
}

for (const code of document.querySelectorAll('.prose pre > code')) {
  const pre = code.parentElement;
  const block = pre.closest('div.highlighter-rouge, figure.highlight') || pre;
  const language = (block.className + ' ' + code.className).match(/\blanguage-([\w+#.-]+)/)?.[1] || 'text';
  const lines = code.textContent.replace(/\n$/, '').split('\n').length;
  pre.dataset.lines = Array.from({length: lines}, (_, i) => i + 1).join('\n');

  const frame = document.createElement('div');
  frame.className = 'snippet';
  frame.innerHTML = `
    <div class="code-bar">
      <span class="filename">
        <svg viewBox="0 0 20 20"><path d="M12 2H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6zm0 0v5h4M7 10h6m-6 4h4"/></svg>
      </span>
      <span class="lang"></span>
      <button type="button" aria-label="코드 복사">
        <svg viewBox="0 0 20 20"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 4V3a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v8a1 1 0 0 0 1 1h1"/></svg>
        <span aria-live="polite">Copy</span>
      </button>
    </div>`;
  const filename = frame.querySelector('.filename');
  if (block.dataset.file) filename.append(block.dataset.file);
  else filename.remove();
  frame.querySelector('.lang').textContent = Object.hasOwn(languageNames, language)
    ? languageNames[language] : language[0].toUpperCase() + language.slice(1);

  const button = frame.querySelector('button');
  const label = button.querySelector('span');
  let timer;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await copySource(code);
      label.textContent = '복사 완료';
    } catch {
      label.textContent = '직접 복사';
    }
    timer = setTimeout(() => label.textContent = 'Copy', 2000);
  });
  block.before(frame);
  frame.append(block);
}
