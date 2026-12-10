async page => {
  const moduleUrl = page.url();
  const origin = new URL(moduleUrl).origin;
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  const remoteRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).hostname.endsWith('.invalid')) remoteRequests.push(request.url());
  });
  const initial = await page.evaluate(async moduleUrl => {
    const {renderChatMarkdown} = await import(moduleUrl);
    const container = document.createElement('article');
    container.id = 'chat-fixture';
    container.style.width = '290px';
    container.style.padding = '12px';
    container.style.font = '14px/1.65 system-ui,sans-serif';
    document.body.replaceChildren(container);
    const fence = String.fromCharCode(96).repeat(3);
    const cpp = 'void app_main() {\n  const int pin = 7; // example\n  printf("Hello");\n}';
    const json = '{"model":"StackChan","ok":true,"pin":7}';
    const svg = '<svg viewBox="0 0 2 2"><rect width="2" height="2"/></svg>';
    const content = [
      '## 固件验证',
      '显示 **粗体** 和 *强调*，GPIO ' + String.fromCharCode(96) + '7' + String.fromCharCode(96) + ' &amp; 装置。',
      '1. Boot firmware\n2. Verify serial',
      '- [x] 编译通过\n- [ ] 读取 UART0',
      '> 板型来自当前项目。',
      '| 端口 | 值 |\n| :--- | ---: |\n| GPIO | 7 |',
      '[Documentation](https://docs.example.invalid) [unsafe](javascript:void(0)) ![unfetched image](https://images.example.invalid/hardware.png)',
      '<script>/* inert test marker */</script>\n\n<img src="https://markup.example.invalid/test.png" />',
      [fence + 'cpp', cpp, fence].join('\n'),
      [fence + 'json', json, fence].join('\n'),
      [fence + 'svg', svg, fence].join('\n'),
    ].join('\n\n');
    renderChatMarkdown(container, content, {locale:'zh-CN', streaming:true});
    const fixedTitle = container.querySelector('h2');
    renderChatMarkdown(container, content + '\n\n' + fence + 'c\nint live =', {locale:'zh-CN', streaming:true});
    const partial = container.querySelector('code[data-language="c"]');
    renderChatMarkdown(container, content + '\n\n' + fence + 'c\nint live = 12;\n' + fence, {locale:'zh-CN', streaming:true});

    const bounded = document.createElement('article');
    renderChatMarkdown(bounded, 'b'.repeat(50_000));
    return {
      heading: fixedTitle?.textContent,
      stableStreamingPrefix: fixedTitle === container.querySelector('h2'),
      partialFenceRaw: partial?.textContent === 'int live =',
      inlineCode: container.querySelector('p code')?.textContent,
      bold: container.querySelector('strong')?.textContent,
      ordered: container.querySelector('ol')?.children.length,
      checkboxes: [...container.querySelectorAll('input[type=checkbox]')].map(box => [box.checked, box.disabled]),
      tableCell: container.querySelector('tbody td:last-child')?.textContent,
      entityDecoded: container.textContent.includes('7 & 装置。'),
      rawHtmlVisible: container.textContent.includes('<script>/* inert test marker */</script>'),
      activeHtml: container.querySelectorAll('script,img,svg,iframe').length,
      safeLinks: [...container.querySelectorAll('a')].map(anchor => [anchor.href,anchor.target,anchor.rel]),
      inertLinkVisible: container.textContent.includes('unsafe'),
      fencedSvgLiteral: container.querySelector('code[data-language=svg]')?.textContent === svg,
      bounded: bounded.textContent.length < 32_009 && bounded.textContent.endsWith('…'),
      cpp,
    };
  }, moduleUrl);

  await page.waitForFunction(() => {
    const css = Array.from(document.styleSheets).some(sheet => sheet.href?.endsWith('/agent/chat-markdown.css'));
    return css && document.querySelector('code[data-language="cpp"] .v3-chat-token-keyword') &&
      document.querySelector('code[data-language="json"] .v3-chat-token-property') &&
      document.querySelector('code[data-language="c"] .v3-chat-token-number');
  });
  await page.getByRole('button', {name:'复制代码', exact:true}).first().click();
  const rendered = await page.evaluate(async () => {
    const container = document.getElementById('chat-fixture');
    const keyword = container.querySelector('code[data-language="cpp"] .v3-chat-token-keyword');
    const string = container.querySelector('code[data-language="cpp"] .v3-chat-token-string');
    return {
      copiedText: await navigator.clipboard.readText(),
      label: container.querySelector('.v3-chat-code-copy').textContent,
      stableWidth: container.scrollWidth === container.clientWidth,
      distinctSyntaxColors: getComputedStyle(keyword).color !== getComputedStyle(string).color,
    };
  });
  const pass = initial.heading==='固件验证' && initial.stableStreamingPrefix && initial.partialFenceRaw &&
    initial.inlineCode==='7' && initial.bold==='粗体' && initial.ordered===2 &&
    JSON.stringify(initial.checkboxes)==='[[true,true],[false,true]]' &&
    initial.tableCell==='7' && initial.entityDecoded && initial.rawHtmlVisible && initial.activeHtml===0 &&
    JSON.stringify(initial.safeLinks)==='[["https://docs.example.invalid/","_blank","noopener noreferrer"]]' &&
    initial.inertLinkVisible && initial.fencedSvgLiteral && initial.bounded && !remoteRequests.length &&
    rendered.copiedText===initial.cpp && rendered.label==='已复制' && rendered.stableWidth && rendered.distinctSyntaxColors;
  if (!pass) throw new Error(JSON.stringify({initial,rendered,remoteRequests}));
  return {passed:pass,heading:initial.heading,tableCell:initial.tableCell,stableStreamingPrefix:initial.stableStreamingPrefix,
    noRemoteImageRequests:remoteRequests.length===0,rawHtmlInert:initial.activeHtml===0,exactCodeCopy:true,
    cssHighlighting:true,renderWidth:290};
}
