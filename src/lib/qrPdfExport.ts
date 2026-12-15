import jsPDF from 'jspdf';
import QRCode from 'qrcode';

export interface PrintablePersonCard {
  id: string;
  fullName: string;
  primaryCode: string; // NIS atau NIP
  subtitle: string; // Nama Kelas atau Jabatan Guru
  qrToken: string;
}

export interface PrintableClassPoster {
  id: string;
  classroomName: string;
  gradeLevel: string | null;
  homeroomName: string | null;
  qrToken: string;
}

export async function exportPersonCardsToPdf(params: {
  schoolName: string;
  title: string;
  fileName: string;
  cards: PrintablePersonCard[];
}) {
  const { schoolName, title, fileName, cards } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // A4: 210 x 297 mm -> 2 kolom x 4 baris = 8 kartu per halaman
  const marginX = 12;
  const marginY = 14;
  const gapX = 6;
  const gapY = 6;
  const cardW = 90;
  const cardH = 62;

  for (let idx = 0; idx < cards.length; idx++) {
    const posInPage = idx % 8;
    if (idx > 0 && posInPage === 0) {
      doc.addPage();
    }

    const col = posInPage % 2;
    const row = Math.floor(posInPage / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const card = cards[idx];
    const qrDataUrl = await QRCode.toDataURL(card.qrToken, {
      width: 360,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    });

    // Kartu Border & Header
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 3, 3);

    // Header biru atas
    doc.setFillColor(2, 132, 199);
    doc.roundedRect(x, y, cardW, 13, 3, 3, 'F');
    doc.rect(x, y + 8, cardW, 5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(schoolName.slice(0, 42), x + 4, y + 5.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(title, x + 4, y + 10.3);

    // Info kiri
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const nameLines = doc.splitTextToSize(card.fullName, 44);
    doc.text(nameLines.slice(0, 2), x + 4, y + 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(card.primaryCode, x + 4, y + 34);
    doc.text(card.subtitle, x + 4, y + 39.5);

    doc.setFont('courier', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`TOKEN: ${card.qrToken.slice(0, 14)}...`, x + 4, y + 56);

    // QR Code Kanan
    doc.addImage(qrDataUrl, 'PNG', x + 51, y + 17, 35, 35);
  }

  doc.save(fileName);
}

export async function exportClassroomPostersToPdf(params: {
  schoolName: string;
  posters: PrintableClassPoster[];
  fileName: string;
}) {
  const { schoolName, posters, fileName } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  for (let i = 0; i < posters.length; i++) {
    if (i > 0) doc.addPage();
    const p = posters[i];

    const qrDataUrl = await QRCode.toDataURL(p.qrToken, {
      width: 600,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'H',
    });

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.roundedRect(18, 20, 174, 255, 6, 6);

    doc.setFillColor(2, 132, 199);
    doc.roundedRect(18, 20, 174, 34, 6, 6, 'F');
    doc.rect(18, 44, 174, 10, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(schoolName, 105, 35, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.text('KODE QR ABSENSI GURU MATA PELAJARAN', 105, 44, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.text(p.classroomName, 105, 76, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.setTextColor(71, 85, 105);
    const meta = [
      p.gradeLevel ? `Tingkat ${p.gradeLevel}` : null,
      p.homeroomName ? `Wali Kelas: ${p.homeroomName}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    if (meta) {
      doc.text(meta, 105, 86, { align: 'center' });
    }

    doc.addImage(qrDataUrl, 'PNG', 45, 98, 120, 120);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    doc.text(
      'Scan kode QR ini menggunakan akun Guru saat memulai jam pelajaran di dalam kelas.',
      105,
      235,
      { align: 'center' }
    );
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`TOKEN RUANGAN: ${p.qrToken}`, 105, 246, { align: 'center' });
  }

  doc.save(fileName);
}
