export const email = 'hello@elfreader.com';

export const pages = [
  {
    slug:'about-us', label:'About Us', type:'AboutPage',
    title:'About Us | Elf Reader',
    description:'Why we built Elf Reader and how it brings page turns, highlights and a personal library to PDFs in your browser.'
  },
  {
    slug:'contact-us', label:'Contact Us', type:'ContactPage',
    title:'Contact Us | Elf Reader',
    description:'Get help with Elf Reader, report a problem with a PDF, suggest a feature or ask a privacy question.'
  },
  {
    slug:'privacy-policy', label:'Privacy Policy',
    title:'Privacy Policy | Elf Reader',
    description:'Learn where Elf Reader stores PDFs, highlights and recognized text, how to clear your browser data and how to contact us about privacy.',
    lead:'Your browser opens and processes your PDFs on your device. You can read and highlight them without creating an account.',
    sections:[
      ['Your PDFs and reading history',
       'When you open a PDF, Elf Reader saves a copy in this browser’s local database so you can reopen it from My Library. It can also save the file name, title, cover, reading position, highlights and marker strokes. Your reading settings and the ID of the last book you opened are stored locally too.',
       'Other people using the same browser profile may be able to see your library. Your books and notes do not automatically sync between devices.'],
      ['Scanned pages and OCR',
       'When a page has no selectable text, Auto OCR starts by default. You can turn it off in Reading settings and use OCR manually. Background OCR can also prepare the next scanned page while you read. You can disable it separately in Reading settings. During recognition, your browser downloads the recognition software and English language data from this site. It reads the page on your device and can save the recognized text locally for faster access. Elf Reader does not send the PDF or page images to an OCR service.'],
      ['What the website receives',
       'When you visit a page or load a resource, the hosting provider receives technical information such as your IP address, the requested address, browser information and the time of the request. The provider may keep logs to deliver the site, investigate errors and protect against abuse.',
       'Opening a PDF does not upload its contents to our servers.'],
      ['Optional Google Analytics cookies',
       'If you accept, Google Analytics sets cookies to distinguish visits and measure use of this website. Google receives cookie identifiers, device and browser information, network information including your IP address, the public page path and usage events. We use aggregate reports to improve the reader. Advertising features are disabled.',
       'We count PDF and sample opens, highlights, OCR requests, switches to dark mode and the time the reader is visible. We do not include file names, document identifiers, PDF contents, search terms or selected passages in analytics events.',
       'Declining keeps Google Analytics off. Your choice is saved in browser storage. You can change it in Cookie settings in the footer or Reading settings. Declining stops future measurement and clears the Google Analytics cookies set here. It does not erase data already sent to Google.'],
      ['Removing your data',
       'Remove a book from My Library to delete its local PDF copy, library entry and cached OCR results. Highlights and marker strokes stay in the browser so you can recover them if you reopen the same file.',
       'To remove individual marks, use the eraser or the Highlights panel. To remove everything, close Elf Reader and clear site data for this website in your browser settings. This also clears your saved library and preferences. It does not delete original files on your device.',
       'Local data can remain until you remove it or your browser clears it. We cannot recover a library that has been cleared.'],
      ['When you email us',
       'We receive your email address and whatever you include in the message. We use this information to respond to your request and follow up on the issue. Your email provider and ours process the message. Please leave out private documents, passwords and sensitive details.',
       'You can ask about a message you sent or request its deletion using the email below. We cannot access your browser’s local library through email.'],
      ['Changes to this policy',
       'This policy covers the Elf Reader website. If we change how the website handles information, we will update this page and its revision date.']
    ]
  },
  {
    slug:'terms-and-conditions', label:'Terms & Conditions',
    title:'Terms & Conditions | Elf Reader',
    description:'Read the terms for using Elf Reader, including document permissions, browser storage, OCR accuracy and support.',
    lead:'These terms cover the Elf Reader website. By using the website, you agree to these terms. If you do not agree, please stop using the service.',
    sections:[
      ['Using Elf Reader',
       'You can use Elf Reader to open, read and annotate PDFs in your browser. The web reader is currently free and does not require an account. Please use it responsibly and follow the laws that apply to you.'],
      ['Your documents',
       'Only open documents you are entitled to use. You keep your rights in your documents and annotations. Opening a PDF does not give Elf Reader ownership of it or grant you permission to share someone else’s work.'],
      ['Your library and backups',
       'Keep your original PDFs and a separate copy of any important notes. Elf Reader saves reading progress and marks in your browser. Marks do not change the original PDF. Clearing site data, using a private window or changing devices may leave those marks unavailable.'],
      ['Reading and text recognition',
       'Some PDFs may look different across browsers. Text recognition can miss words, numbers or punctuation, especially in low-quality scans. Check important passages against the original page before relying on them.'],
      ['Responsible use',
       'Do not disrupt the site, attempt to access another person’s data, bypass access controls or use the service to distribute harmful material. Respect the rights of authors, publishers and other readers.'],
      ['Availability and changes',
       'We may update features or temporarily interrupt the site for maintenance. We cannot promise that every file will open or that the service will always be available. Nothing in these terms limits rights that applicable law does not allow you to waive.',
       'If we revise these terms, we will post the updated version here with a new revision date.']
    ]
  }
].map(page=>({...page,info:true}));
