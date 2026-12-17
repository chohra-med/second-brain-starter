// pdf_pages.swift: draw every page of a PDF as p001.png, p002.png, ... (reviewer-slides skill).
// usage: swift pdf_pages.swift <deck.pdf> <out folder>
import AppKit
import PDFKit

let args = CommandLine.arguments
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
    FileHandle.standardError.write("usage: swift pdf_pages.swift <deck.pdf> <out folder>\n".data(using: .utf8)!)
    exit(2)
}
let out = args[2]
for i in 0..<doc.pageCount {
    guard let page = doc.page(at: i) else { continue }
    let box = page.bounds(for: .mediaBox)
    let k = 1600.0 / max(box.width, 1)
    let img = page.thumbnail(of: NSSize(width: box.width * k, height: box.height * k), for: .mediaBox)
    guard let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:]) else { continue }
    let name = String(format: "%@/p%03d.png", out, i + 1)
    try? png.write(to: URL(fileURLWithPath: name))
}
print("pages \(doc.pageCount)")
