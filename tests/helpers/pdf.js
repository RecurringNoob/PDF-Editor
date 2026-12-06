import {
  PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream, StandardFonts, degrees,
} from 'pdf-lib';

/** A blank PDF with `pages` US-Letter pages. */
export const makePdf = async (pages = 1) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([612, 792]);
  return doc.save();
};

/**
 * A one-page PDF with real text. Positions are given in PDF space (y-up), which is
 * what pdf-lib draws in; the app works in y-down "page units" (baseline = 792 - y).
 * Returns each line's width so tests can build matching edit rectangles.
 */
export const makeTextPdf = async (lines, { rotate = 0, cropBox = null } = {}) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  if (rotate) page.setRotation(degrees(rotate));
  if (cropBox) page.setCropBox(...cropBox);
  const widths = lines.map(({ text, x, y, size = 12 }) => {
    page.drawText(text, { x, y, size, font });
    return font.widthOfTextAtSize(text, size);
  });
  return { bytes: await doc.save(), widths };
};

/** The decoded content-stream text of one page of a saved PDF. */
export const pageContent = async (bytes, pageIndex) => {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(pageIndex).node.Contents();
  const parts = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
  return parts
    .map((ref) => {
      const stream = doc.context.lookup(ref);
      const raw = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
      return Buffer.from(raw).toString('latin1');
    })
    .join('\n');
};

/** How many times a PDF operator appears as its own token, e.g. count(content, 're'). */
export const countOperator = (content, op) =>
  content.split(/\s+/).filter((token) => token === op).length;
