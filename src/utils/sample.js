/**
 * Builds a two-page demo document in the browser: page 1 has real text (for Edit
 * text), page 2 is a picture of text, like a scan (for OCR).
 */
export const createSampleFile = async () => {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const first = doc.addPage([595, 842]);
  first.drawText('Try the editor', { x: 60, y: 760, size: 28, font: bold });
  [
    'Choose Edit text, click this line and retype it.',
    'The original is removed from the exported file, not covered.',
    'Draw, highlight or add shapes anywhere on the page.',
    'Page 2 is a scan: run OCR there to make it editable.',
  ].forEach((line, i) => first.drawText(line, { x: 60, y: 700 - i * 32, size: 14, font, color: rgb(0.15, 0.15, 0.15) }));

  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#222';
  ctx.font = '36px Arial, sans-serif';
  ['This page is only an image.', 'Its words cannot be selected yet.', 'Run OCR to recognize them.']
    .forEach((line, i) => ctx.fillText(line, 120, 200 + i * 70));
  const png = await doc.embedPng(canvas.toDataURL('image/png'));
  doc.addPage([595, 842]).drawImage(png, { x: 0, y: 0, width: 595, height: 842 });

  return new File([await doc.save()], 'sample.pdf', { type: 'application/pdf' });
};
