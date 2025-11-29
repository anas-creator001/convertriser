const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const dotenv = require("dotenv");
const { PDFDocument } = require("pdf-lib");
const JSZip = require("jszip");
const sharp = require("sharp"); // image conversions [web:478][web:517]

dotenv.config();

// uploads
const upload = multer({ dest: "uploads/" });
const uploadSingle = upload.single("file");
const uploadMultiple = upload.array("files", 20);
const uploadSign = upload.fields([
  { name: "pdf", maxCount: 1 },
  { name: "signature", maxCount: 1 },
]);

const app = express();
const PORT = process.env.PORT || 4000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(__dirname));

// CORS بسيط
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept"
  );
  next();
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ========== 1) Word -> PDF ==========
app.post("/api/word-to-pdf", uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (![".doc", ".docx"].includes(ext)) {
      fs.unlinkSync(req.file.path);
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .doc or .docx" });
    }

    const outputDir = __dirname;
    console.log("Word input file:", req.file.path);

    try {
      const sofficePath = process.env.LIBREOFFICE_PATH || "soffice";
      console.log("Using LibreOffice at:", sofficePath);

      execSync(
        `"${sofficePath}" --headless --convert-to pdf --outdir "${outputDir}" "${req.file.path}"`,
        { stdio: "inherit" }
      );
      console.log("Word->PDF conversion done");
    } catch (err) {
      console.error("LibreOffice Word->PDF error:", err.message);
      fs.unlinkSync(req.file.path);
      return res
        .status(500)
        .json({ error: "LibreOffice conversion failed: " + err.message });
    }

    const pdfFiles = fs
      .readdirSync(outputDir)
      .filter((f) => f.toLowerCase().endsWith(".pdf"));

    if (pdfFiles.length === 0) {
      fs.unlinkSync(req.file.path);
      return res
        .status(500)
        .json({ error: "PDF was not created by LibreOffice." });
    }

    const outputFile = path.join(outputDir, pdfFiles[0]);
    const pdfBuffer = fs.readFileSync(outputFile);
    const fileName = path.basename(req.file.originalname, ext);

    try {
      fs.unlinkSync(req.file.path);
    } catch {}
    try {
      fs.unlinkSync(outputFile);
    } catch {}

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}.pdf"`
    );
    return res.send(pdfBuffer);
  } catch (err) {
    console.error("Main Word->PDF error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 2) PDF -> Word ==========
app.post("/api/pdf-to-word", uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== ".pdf") {
      fs.unlinkSync(req.file.path);
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .pdf" });
    }

    const outputDir = __dirname;
    console.log("PDF input file:", req.file.path);

    try {
      const sofficePath = process.env.LIBREOFFICE_PATH || "soffice";
      console.log("Using LibreOffice at:", sofficePath);

      execSync(
        `"${sofficePath}" --headless --infilter="writer_pdf_import" --convert-to docx --outdir "${outputDir}" "${req.file.path}"`,
        { stdio: "inherit" }
      );
      console.log("PDF->DOCX conversion done");
    } catch (err) {
      console.error("LibreOffice PDF->DOCX error:", err.message);
      fs.unlinkSync(req.file.path);
      return res
        .status(500)
        .json({ error: "LibreOffice conversion failed: " + err.message });
    }

    const docxFiles = fs
      .readdirSync(outputDir)
      .filter((f) => f.toLowerCase().endsWith(".docx"));

    if (docxFiles.length === 0) {
      fs.unlinkSync(req.file.path);
      return res
        .status(500)
        .json({ error: "DOCX was not created by LibreOffice." });
    }

    const outputFile = path.join(outputDir, docxFiles[0]);
    const docxBuffer = fs.readFileSync(outputFile);
    const fileName = path.basename(req.file.originalname, ext);

    try {
      fs.unlinkSync(req.file.path);
    } catch {}
    try {
      fs.unlinkSync(outputFile);
    } catch {}

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}.docx"`
    );
    return res.send(docxBuffer);
  } catch (err) {
    console.error("Main PDF->Word error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 3) Compress PDF ==========
app.post("/api/compress-pdf", uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== ".pdf") {
      fs.unlinkSync(req.file.path);
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .pdf" });
    }

    const outputDir = __dirname;
    console.log("PDF input file (compress):", req.file.path);

    let outputFile;
    try {
      const sofficePath = process.env.LIBREOFFICE_PATH || "soffice";
      console.log("Using LibreOffice at:", sofficePath);

      execSync(
        `"${sofficePath}" --headless --convert-to pdf:writer_pdf_Export --outdir "${outputDir}" "${req.file.path}"`,
        { stdio: "inherit" }
      );
      console.log("PDF compression (re-export) done");

      const generatedPdfs = fs
        .readdirSync(outputDir)
        .filter(
          (f) =>
            f.toLowerCase().endsWith(".pdf") &&
            path.join(outputDir, f) !== req.file.path
        );

      if (generatedPdfs.length === 0) {
        fs.unlinkSync(req.file.path);
        return res
          .status(500)
          .json({ error: "Compressed PDF was not created." });
      }

      outputFile = path.join(outputDir, generatedPdfs[0]);
    } catch (err) {
      console.error("LibreOffice compress error:", err.message);
      fs.unlinkSync(req.file.path);
      return res
        .status(500)
        .json({ error: "LibreOffice compression failed: " + err.message });
    }

    const pdfBuffer = fs.readFileSync(outputFile);
    const fileName = path.basename(req.file.originalname, ext);

    const originalSize = req.file.size;
    const compressedSize = pdfBuffer.length;
    const compressionRatio = Math.round(
      (1 - compressedSize / originalSize) * 100
    );

    try {
      fs.unlinkSync(req.file.path);
    } catch {}
    try {
      fs.unlinkSync(outputFile);
    } catch {}

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}_compressed.pdf"`
    );
    res.setHeader("X-Compression-Ratio", compressionRatio.toString());
    return res.send(pdfBuffer);
  } catch (err) {
    console.error("Main compress PDF error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 4) Split PDF ==========
app.post("/api/split-pdf", uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== ".pdf") {
      fs.unlinkSync(req.file.path);
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .pdf" });
    }

    console.log("PDF input file (split):", req.file.path);

    const inputBytes = fs.readFileSync(req.file.path);
    const originalPdf = await PDFDocument.load(inputBytes);
    const totalPages = originalPdf.getPageCount();

    if (totalPages > 100) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        error:
          "This demo only supports PDFs up to 100 pages for splitting.",
      });
    }

    const zip = new JSZip();

    for (let i = 0; i < totalPages; i++) {
      const newPdf = await PDFDocument.create();
      const [copiedPage] = await newPdf.copyPages(originalPdf, [i]);
      newPdf.addPage(copiedPage);

      const newPdfBytes = await newPdf.save();
      const baseName = path.basename(req.file.originalname, ext);
      const outName = `${baseName}_page_${i + 1}.pdf`;
      zip.file(outName, newPdfBytes);
    }

    const zipBytes = await zip.generateAsync({ type: "nodebuffer" });

    try {
      fs.unlinkSync(req.file.path);
    } catch {}

    const baseName = path.basename(req.file.originalname, ext);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${baseName}_split.zip"`
    );
    return res.send(zipBytes);
  } catch (err) {
    console.error("Main split PDF error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 5) Merge PDFs ==========
app.post("/api/merge-pdf", uploadMultiple, async (req, res) => {
  try {
    const files = req.files;

    if (!files || files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    for (const f of files) {
      const ext = path.extname(f.originalname).toLowerCase();
      if (ext !== ".pdf") {
        files.forEach((file) => {
          try {
            fs.unlinkSync(file.path);
          } catch {}
        });
        return res
          .status(400)
          .json({ error: "All files must be .pdf" });
      }
    }

    if (files.length > 20) {
      files.forEach((file) => {
        try {
          fs.unlinkSync(file.path);
        } catch {}
      });
      return res.status(400).json({
        error: "This demo only supports merging up to 20 PDF files.",
      });
    }

    console.log("Merging PDFs:", files.map((f) => f.path));

    const mergedPdf = await PDFDocument.create();

    for (const file of files) {
      const pdfBytes = fs.readFileSync(file.path);
      const pdf = await PDFDocument.load(pdfBytes);
      const copiedPages = await mergedPdf.copyPages(
        pdf,
        pdf.getPageIndices()
      );
      copiedPages.forEach((p) => mergedPdf.addPage(p));
    }

    const mergedBytes = await mergedPdf.save();

    files.forEach((file) => {
      try {
        fs.unlinkSync(file.path);
      } catch {}
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="merged.pdf"`
    );
    return res.send(Buffer.from(mergedBytes));
  } catch (err) {
    console.error("Main merge PDF error:", err);
    if (req.files) {
      req.files.forEach((file) => {
        try {
          fs.unlinkSync(file.path);
        } catch {}
      });
    }
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 6) Sign PDF ==========
app.post("/api/sign-pdf", uploadSign, async (req, res) => {
  try {
    const files = req.files || {};
    const pdfFile = files.pdf && files.pdf[0];
    const signFile = files.signature && files.signature[0];
    const pageIndexRaw = req.body.pageIndex;

    if (!pdfFile || !signFile) {
      return res.status(400).json({
        error: "Both PDF file and signature image are required.",
      });
    }

    const extPdf = path.extname(pdfFile.originalname).toLowerCase();
    if (extPdf !== ".pdf") {
      try {
        fs.unlinkSync(pdfFile.path);
        fs.unlinkSync(signFile.path);
      } catch {}
      return res.status(400).json({ error: "PDF file must be .pdf" });
    }

    const sigExt = path.extname(signFile.originalname).toLowerCase();
    if (![".png", ".jpg", ".jpeg"].includes(sigExt)) {
      try {
        fs.unlinkSync(pdfFile.path);
        fs.unlinkSync(signFile.path);
      } catch {}
      return res.status(400).json({
        error: "Signature must be .png, .jpg or .jpeg",
      });
    }

    const pdfBytes = fs.readFileSync(pdfFile.path);
    const signBytes = fs.readFileSync(signFile.path);

    const pdfDoc = await PDFDocument.load(pdfBytes);
    const totalPages = pdfDoc.getPageCount();

    let pageIndex = parseInt(pageIndexRaw, 10);
    if (isNaN(pageIndex) || pageIndex < 1) pageIndex = 1;
    if (pageIndex > totalPages) pageIndex = totalPages;

    const page = pdfDoc.getPage(pageIndex - 1);

    let signImage;
    if (sigExt === ".png") {
      signImage = await pdfDoc.embedPng(signBytes);
    } else {
      signImage = await pdfDoc.embedJpg(signBytes);
    }

    const { width, height } = signImage.size();

    const pageWidth = page.getWidth();
    const pageHeight = page.getHeight();

    const targetWidth = pageWidth * 0.25;
    const scale = targetWidth / width;
    const drawWidth = width * scale;
    const drawHeight = height * scale;

    const marginX = 36;
    const marginY = 36;

    const x = pageWidth - drawWidth - marginX;
    const y = marginY;

    page.drawImage(signImage, {
      x,
      y,
      width: drawWidth,
      height: drawHeight,
    });

    const signedBytes = await pdfDoc.save();

    try {
      fs.unlinkSync(pdfFile.path);
      fs.unlinkSync(signFile.path);
    } catch {}

    const baseName = path.basename(pdfFile.originalname, extPdf);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${baseName}_signed.pdf"`
    );
    return res.send(Buffer.from(signedBytes));
  } catch (err) {
    console.error("Sign PDF error:", err);
    if (req.files) {
      Object.values(req.files)
        .flat()
        .forEach((f) => {
          try {
            fs.unlinkSync(f.path);
          } catch {}
        });
    }
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 7) PNG -> JPG ==========
app.post("/api/png-to-jpg", uploadSingle, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== ".png") {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .png" });
    }

    console.log("PNG input file:", req.file.path);

    const inputPath = req.file.path;
    const baseName = path.basename(req.file.originalname, ext);

    try {
      const jpgBuffer = await sharp(inputPath).jpeg({ quality: 90 }).toBuffer(); // [web:483][web:486]

      try {
        fs.unlinkSync(inputPath);
      } catch {}

      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${baseName}.jpg"`
      );
      return res.send(jpgBuffer);
    } catch (err) {
      console.error("Sharp PNG->JPG error:", err.message);
      try {
        fs.unlinkSync(inputPath);
      } catch {}
      return res
        .status(500)
        .json({ error: "Image conversion failed: " + err.message });
    }
  } catch (err) {
    console.error("Main PNG->JPG error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

// ========== 8) JPG -> PNG ==========
app.post("/api/jpg-to-png", uploadSingle, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (![".jpg", ".jpeg"].includes(ext)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
      return res
        .status(400)
        .json({ error: "Invalid file type. Use .jpg or .jpeg" });
    }

    console.log("JPG input file:", req.file.path);

    const inputPath = req.file.path;
    const baseName = path.basename(req.file.originalname, ext);

    try {
      const pngBuffer = await sharp(inputPath).png().toBuffer(); // [web:483][web:486]

      try {
        fs.unlinkSync(inputPath);
      } catch {}

      res.setHeader("Content-Type", "image/png");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${baseName}.png"`
      );
      return res.send(pngBuffer);
    } catch (err) {
      console.error("Sharp JPG->PNG error:", err.message);
      try {
        fs.unlinkSync(inputPath);
      } catch {}
      return res
        .status(500)
        .json({ error: "Image conversion failed: " + err.message });
    }
  } catch (err) {
    console.error("Main JPG->PNG error:", err);
    try {
      if (req.file) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(500).json({ error: "Server error: " + err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
