using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using PDFtoImage;
using SkiaSharp;
using Tesseract;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Exceptions;

namespace CollegeManagement.API.Services.Implementations
{
    public class SyllabusPdfExtractionService : ISyllabusPdfExtractionService
    {
        private const long MaxPdfSizeBytes = 10 * 1024 * 1024; // 10 MB
        private const int MaxOcrPages = 25;
        private const int MinSelectableCharsPerPage = 25;

        private static readonly Regex ExplicitChapterRegex = new(
            @"^(?:unit|chapter|module|lesson|block|part)\s*(?:-|–|:|\.|#)?\s*(?:[IVXLCDM]+|\d+)\b\s*(?:[:.\-–—)\]]\s*)?(.*)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex SectionChapterRegex = new(
            @"^section\s+(?:[A-Z]|[IVXLCDM]+|\d+)\s*(?:[:.\-–—)]\s*)(.+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex TopNumberedHeadingRegex = new(
            @"^(?:(\d{1,2})|([IVXLCDM]{1,6}))\s*[\.\)]\s+([A-Za-z].+)$",
            RegexOptions.Compiled);

        private static readonly Regex SubNumberedTopicRegex = new(
            @"^(?:\d{1,2}\.\d{1,2}(?:\.\d{1,2})?|\([a-zA-Z0-9]+\)|[a-zA-Z]\)|[ivxlcdm]+\))\s*[:.\-–—]?\s*(.+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex BulletTopicRegex = new(
            @"^(?:[\u2022\u25CF\u25CB\u25AA\u25AB\u2023\-\*\u2013\u2014]+|o\s+)\s*(.+)$",
            RegexOptions.Compiled);

        private static readonly Regex TopicsPrefixRegex = new(
            @"^(?:topics?|sub\s*-?\s*topics?|contents?|syllabus|covered\s+topics?)\s*[:\-–—]\s*(.*)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex PeriodSuffixRegex = new(
            @"(?:[\(\[\-–—,:]\s*)?(\d{1,3})\s*(?:periods?|hrs?|hours?|classes|lectures?)\s*[\)\]]?\.?$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex StandalonePeriodMetadataRegex = new(
            @"^(?:(?:estimated|total|teaching)\s+)*(?:periods?|classes|lectures?)(?:\s*[:=\-]\s*|\s+)(\d{1,3})$|^(\d{1,3})\s*(?:periods?|classes|lectures?)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex NoiseLineRegex = new(
            @"^(?:page\s*\d+(?:\s*(?:of|/)\s*\d+)?|\d+\s*/\s*\d+|[-_=~\.\s]{3,}|https?://\S+)$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private readonly string? _tessDataPath;
        private readonly ILogger<SyllabusPdfExtractionService> _logger;

        public SyllabusPdfExtractionService(
            IWebHostEnvironment env,
            ILogger<SyllabusPdfExtractionService> logger)
        {
            _logger = logger;
            var candidates = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "Resources", "tessdata"),
                Path.Combine(env.ContentRootPath, "Resources", "tessdata")
            };
            _tessDataPath = candidates.FirstOrDefault(dir => Directory.Exists(dir) && File.Exists(Path.Combine(dir, "eng.traineddata")));
        }

        public async Task<SyllabusPdfExtractionResponseDto> ExtractFromPdfAsync(IFormFile file, CancellationToken cancellationToken = default)
        {
            byte[] pdfBytes = await ValidateAndReadPdfAsync(file, cancellationToken);
            string safeFileName = Path.GetFileName(file.FileName ?? "syllabus.pdf");

            return await Task.Run(() => ExtractInternal(pdfBytes, safeFileName, cancellationToken), cancellationToken);
        }

        private async Task<byte[]> ValidateAndReadPdfAsync(IFormFile file, CancellationToken cancellationToken)
        {
            if (file == null || file.Length <= 0)
            {
                throw new ValidationException("Please select a valid PDF file to extract.");
            }

            if (file.Length > MaxPdfSizeBytes)
            {
                throw new ValidationException("Syllabus PDF size must not exceed 10 MB.");
            }

            var safeName = Path.GetFileName(file.FileName ?? string.Empty);
            if (!string.Equals(Path.GetExtension(safeName), ".pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException("Only .pdf files are supported for syllabus extraction.");
            }

            if (!string.IsNullOrWhiteSpace(file.ContentType) &&
                !file.ContentType.Contains("pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException("Uploaded file must have a valid PDF content type (application/pdf).");
            }

            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, cancellationToken);
            var bytes = ms.ToArray();

            if (bytes.Length < 5 || Encoding.ASCII.GetString(bytes, 0, 5) != "%PDF-")
            {
                throw new ValidationException("The uploaded file is not a valid PDF document.");
            }

            return bytes;
        }

        private SyllabusPdfExtractionResponseDto ExtractInternal(byte[] pdfBytes, string fileName, CancellationToken cancellationToken)
        {
            var warnings = new List<string>();
            var allLines = new List<string>();
            int pageCount;
            int textPages = 0;
            int ocrPages = 0;

            try
            {
                using var document = PdfDocument.Open(pdfBytes);
                pageCount = document.NumberOfPages;

                if (pageCount <= 0)
                {
                    throw new ValidationException("The uploaded PDF contains no pages.");
                }

                TesseractEngine? ocrEngine = null;
                try
                {
                    foreach (var page in document.GetPages())
                    {
                        cancellationToken.ThrowIfCancellationRequested();

                        var pageLines = ExtractReadableLinesFromPdfPigPage(page);
                        int alnumCount = pageLines.Sum(l => l.Count(char.IsLetterOrDigit));

                        if (alnumCount >= MinSelectableCharsPerPage)
                        {
                            textPages++;
                            allLines.AddRange(pageLines);
                            continue;
                        }

                        // Scanned / image-only page -> fall back to OCR
                        if (ocrPages >= MaxOcrPages)
                        {
                            warnings.Add($"OCR was capped at {MaxOcrPages} scanned pages; remaining scanned pages were skipped.");
                            continue;
                        }

                        if (_tessDataPath == null)
                        {
                            throw new InvalidOperationException("OCR engine training data (eng.traineddata) is missing on the server.");
                        }

                        ocrEngine ??= new TesseractEngine(_tessDataPath, "eng", EngineMode.Default);
                        var ocrLines = ExtractLinesViaOcr(pdfBytes, page.Number - 1, ocrEngine);
                        if (ocrLines.Count > 0)
                        {
                            ocrPages++;
                            allLines.AddRange(ocrLines);
                        }
                    }
                }
                finally
                {
                    ocrEngine?.Dispose();
                }
            }
            catch (PdfDocumentEncryptedException)
            {
                throw new ValidationException("Password-protected or encrypted PDFs are not supported. Please upload an unlocked PDF.");
            }
            catch (ValidationException)
            {
                throw;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex) when (ex is PdfDocumentFormatException || ex.Message.Contains("Invalid PDF", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogWarning(ex, "Corrupted or unsupported PDF received during syllabus extraction: {FileName}", fileName);
                throw new ValidationException("The uploaded PDF appears corrupted or uses an unsupported PDF format.");
            }

            if (ocrPages > 0)
            {
                warnings.Add($"OCR was used on {ocrPages} scanned page(s). Please review extracted chapter and topic names before saving.");
            }

            var cleanedLines = CleanRawLines(allLines);
            if (cleanedLines.Count == 0)
            {
                throw new ValidationException("No readable chapters or text could be extracted from the uploaded PDF. Ensure the document is clear and try again.");
            }

            var chapters = ParseChaptersAndTopics(cleanedLines, warnings);
            if (chapters.Count == 0)
            {
                throw new ValidationException("Could not identify chapter or topic structure from the PDF text. Please review the PDF formatting or enter chapters manually.");
            }

            string mode = textPages > 0 && ocrPages > 0
                ? "Mixed"
                : ocrPages > 0 ? "Ocr" : "Text";

            return new SyllabusPdfExtractionResponseDto
            {
                ExtractionMode = mode,
                FileName = fileName,
                FileSizeBytes = pdfBytes.LongLength,
                PageCount = pageCount,
                Warnings = warnings.Distinct().ToList(),
                Chapters = chapters
            };
        }

        private static List<string> ExtractReadableLinesFromPdfPigPage(UglyToad.PdfPig.Content.Page page)
        {
            var words = page.GetWords()?.ToList();
            if (words != null && words.Count > 0)
            {
                // Group words into visual lines using Y-baseline proximity, sorted Top -> Bottom
                var ordered = words
                    .OrderByDescending(w => w.BoundingBox.Bottom)
                    .ThenBy(w => w.BoundingBox.Left)
                    .ToList();

                var lines = new List<List<Word>>();
                foreach (var word in ordered)
                {
                    if (string.IsNullOrWhiteSpace(word.Text)) continue;
                    var wordY = word.BoundingBox.Bottom;
                    var lineHeight = Math.Max(4.0, word.BoundingBox.Height * 0.6);

                    var lastLine = lines.LastOrDefault();
                    if (lastLine != null && Math.Abs(lastLine[0].BoundingBox.Bottom - wordY) <= lineHeight)
                    {
                        lastLine.Add(word);
                    }
                    else
                    {
                        lines.Add(new List<Word> { word });
                    }
                }

                return lines
                    .Select(line => string.Join(" ", line.OrderBy(w => w.BoundingBox.Left).Select(w => w.Text.Trim())))
                    .Where(l => !string.IsNullOrWhiteSpace(l))
                    .ToList();
            }

            var raw = page.Text ?? string.Empty;
            return raw
                .Split(new[] { "\r\n", "\n", "\r" }, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => l.Trim())
                .Where(l => !string.IsNullOrWhiteSpace(l))
                .ToList();
        }

        private List<string> ExtractLinesViaOcr(byte[] pdfBytes, int zeroBasedPageIndex, TesseractEngine engine)
        {
            if (!OperatingSystem.IsWindows() && !OperatingSystem.IsLinux() && !OperatingSystem.IsMacOS())
            {
                throw new InvalidOperationException("OCR rendering is only supported on Windows, Linux, and macOS hosts.");
            }

            using var pngStream = new MemoryStream();
            var renderOptions = new RenderOptions
            {
                Dpi = 250,
                WithAnnotations = false,
                Grayscale = true,
                BackgroundColor = SKColors.White
            };

            Conversion.SavePng(pngStream, pdfBytes, new Index(zeroBasedPageIndex), options: renderOptions);
            var pngBytes = pngStream.ToArray();
            if (pngBytes.Length == 0) return new List<string>();

            using var pix = Pix.LoadFromMemory(pngBytes);
            using var page = engine.Process(pix);
            var text = page.GetText() ?? string.Empty;

            return text
                .Split(new[] { "\r\n", "\n", "\r" }, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => l.Trim())
                .Where(l => !string.IsNullOrWhiteSpace(l))
                .ToList();
        }

        private static List<string> CleanRawLines(List<string> rawLines)
        {
            var cleaned = new List<string>();
            foreach (var raw in rawLines)
            {
                var normalized = Regex.Replace(raw, @"\s+", " ").Trim();
                if (string.IsNullOrWhiteSpace(normalized)) continue;
                if (NoiseLineRegex.IsMatch(normalized)) continue;
                cleaned.Add(normalized);
            }
            return cleaned;
        }

        private static List<ExtractedSyllabusChapterDto> ParseChaptersAndTopics(List<string> lines, List<string> warnings)
        {
            bool hasExplicitChapters = lines.Any(l => ExplicitChapterRegex.IsMatch(l) || SectionChapterRegex.IsMatch(l));
            bool hasSubItems = lines.Any(l => SubNumberedTopicRegex.IsMatch(l) || BulletTopicRegex.IsMatch(l));

            var chapters = new List<ExtractedSyllabusChapterDto>();
            ExtractedSyllabusChapterDto? currentChapter = null;
            var looseLines = new List<string>();

            foreach (var line in lines)
            {
                if (TryParseChapterHeading(line, hasExplicitChapters, hasSubItems, out string chName, out int periods))
                {
                    currentChapter = new ExtractedSyllabusChapterDto
                    {
                        ChapterName = Truncate(chName, 200),
                        EstimatedPeriods = periods,
                        SequenceNo = chapters.Count + 1
                    };
                    chapters.Add(currentChapter);
                    continue;
                }

                if (currentChapter == null)
                {
                    // Before first heading: ignore metadata headers unless nothing else gets parsed
                    if (!IsDocumentHeaderMetadata(line) && !TryParseStandalonePeriodMetadata(line, out _))
                    {
                        looseLines.Add(line);
                    }
                    continue;
                }

                if (TryParseStandalonePeriodMetadata(line, out int standalonePeriods))
                {
                    currentChapter.EstimatedPeriods = standalonePeriods;
                    continue;
                }

                AddTopicsFromLine(currentChapter, line);
            }

            // Fallback if no explicit chapters matched
            if (chapters.Count == 0 && looseLines.Count > 0)
            {
                var fallbackChapter = new ExtractedSyllabusChapterDto
                {
                    ChapterName = "Chapter 1: Extracted Syllabus Content",
                    EstimatedPeriods = 0,
                    SequenceNo = 1
                };
                foreach (var line in looseLines)
                {
                    AddTopicsFromLine(fallbackChapter, line);
                }
                if (fallbackChapter.Topics.Count > 0)
                {
                    chapters.Add(fallbackChapter);
                    warnings.Add("No explicit chapter/unit headings were detected; extracted items were grouped under a single chapter for review.");
                }
            }

            // Clean duplicates & fix 1-based SequenceNo
            foreach (var ch in chapters)
            {
                var uniqueTopics = new List<ExtractedSyllabusTopicDto>();
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var t in ch.Topics)
                {
                    var name = t.TopicName.Trim();
                    if (string.IsNullOrWhiteSpace(name) || !seen.Add(name)) continue;
                    t.TopicName = Truncate(name, 200);
                    t.SequenceNo = uniqueTopics.Count + 1;
                    uniqueTopics.Add(t);
                }
                ch.Topics = uniqueTopics;
            }

            if (chapters.Any(c => c.Topics.Count == 0))
            {
                warnings.Add("Some detected chapters have no subtopics; you can add or merge topics in the preview before saving.");
            }

            return chapters;
        }

        private static bool TryParseChapterHeading(
            string line,
            bool hasExplicitChapters,
            bool hasSubItems,
            out string chapterName,
            out int estimatedPeriods)
        {
            chapterName = string.Empty;
            estimatedPeriods = 0;

            if (TopicsPrefixRegex.IsMatch(line) || BulletTopicRegex.IsMatch(line) || SubNumberedTopicRegex.IsMatch(line))
            {
                return false;
            }

            var mExplicit = ExplicitChapterRegex.Match(line);
            if (mExplicit.Success)
            {
                var titlePart = mExplicit.Groups[1].Value.Trim();
                // Retain full prefix if titlePart is empty (e.g. "Unit 1")
                var candidate = string.IsNullOrWhiteSpace(titlePart) ? line : titlePart;
                ExtractPeriods(ref candidate, out estimatedPeriods);
                chapterName = CleanHeadingPunctuation(string.IsNullOrWhiteSpace(candidate) ? line : candidate);
                return !string.IsNullOrWhiteSpace(chapterName);
            }

            var mSection = SectionChapterRegex.Match(line);
            if (mSection.Success)
            {
                var candidate = mSection.Groups[1].Value.Trim();
                ExtractPeriods(ref candidate, out estimatedPeriods);
                chapterName = CleanHeadingPunctuation(candidate);
                return !string.IsNullOrWhiteSpace(chapterName);
            }

            // If PDF uses top-level "1. Chapter Name" (and doesn't conflict with explicit Unit/Chapter headings, OR has sub-items/periods)
            var mNum = TopNumberedHeadingRegex.Match(line);
            if (mNum.Success && (!hasExplicitChapters || hasSubItems || PeriodSuffixRegex.IsMatch(line)))
            {
                var candidate = mNum.Groups[3].Value.Trim();
                // Avoid treating long full sentences as chapter headings
                if (candidate.Length <= 140 && !candidate.EndsWith(".", StringComparison.Ordinal))
                {
                    ExtractPeriods(ref candidate, out estimatedPeriods);
                    chapterName = CleanHeadingPunctuation(candidate);
                    return !string.IsNullOrWhiteSpace(chapterName);
                }
            }

            return false;
        }

        private static void AddTopicsFromLine(ExtractedSyllabusChapterDto chapter, string line)
        {
            if (IsDocumentHeaderMetadata(line)) return;

            var working = line.Trim();

            var mPrefix = TopicsPrefixRegex.Match(working);
            if (mPrefix.Success)
            {
                working = mPrefix.Groups[1].Value.Trim();
                if (string.IsNullOrWhiteSpace(working)) return;
            }
            else
            {
                var mSub = SubNumberedTopicRegex.Match(working);
                if (mSub.Success)
                {
                    working = mSub.Groups[1].Value.Trim();
                }
                else
                {
                    var mBullet = BulletTopicRegex.Match(working);
                    if (mBullet.Success)
                    {
                        working = mBullet.Groups[1].Value.Trim();
                    }
                }
            }

            // Support semicolon-separated topics OR comma-separated syllabus topic lists
            var parts = SplitInlineTopics(working);
            foreach (var part in parts)
            {
                var topicText = CleanHeadingPunctuation(part);
                if (string.IsNullOrWhiteSpace(topicText) || topicText.Length < 2) continue;

                chapter.Topics.Add(new ExtractedSyllabusTopicDto
                {
                    TopicName = topicText,
                    SequenceNo = chapter.Topics.Count + 1
                });
            }
        }

        private static IEnumerable<string> SplitInlineTopics(string text)
        {
            if (text.Contains(';'))
            {
                return text.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            }

            if (text.Contains(','))
            {
                var commaParts = text.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                if (commaParts.Length >= 2 && commaParts.All(p => p.Length <= 80))
                {
                    return commaParts;
                }
            }

            return new[] { text };
        }

        private static void ExtractPeriods(ref string text, out int periods)
        {
            periods = 0;
            var match = PeriodSuffixRegex.Match(text);
            if (match.Success && int.TryParse(match.Groups[1].Value, out int parsed))
            {
                periods = Math.Clamp(parsed, 0, 1000);
                text = text[..match.Index].Trim();
            }
        }

        private static bool TryParseStandalonePeriodMetadata(string line, out int periods)
        {
            periods = 0;
            var match = StandalonePeriodMetadataRegex.Match(line.Trim());
            var value = match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Value;
            if (!match.Success || !int.TryParse(value, out int parsed)) return false;
            periods = Math.Clamp(parsed, 0, 1000);
            return true;
        }

        private static string CleanHeadingPunctuation(string value)
            => Regex.Replace(value.Trim(), @"^[\s:\-–—•*]+|[\s:\-–—;]+$", string.Empty).Trim();

        private static bool IsDocumentHeaderMetadata(string line)
            => Regex.IsMatch(line, @"^(?:subject\s*code|course\s*code|academic\s*year|board\s*of|max\s*marks|syllabus\s*(?:for|outline)?|curriculum)\b", RegexOptions.IgnoreCase)
               && line.Length < 100;

        private static string Truncate(string value, int maxLen)
            => value.Length <= maxLen ? value : value[..maxLen];
    }
}
