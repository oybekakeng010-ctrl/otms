import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { ExamResult } from '../types';

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateResultPdf(result: ExamResult, platformName = 'MILLIY TEST MOCK'): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas kontekstini yaratib bo‘lmadi.');

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle institutional frame
  ctx.strokeStyle = '#0B1F3A';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, width - 84, height - 84);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  // Top Header Band
  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(56, 56, width - 112, 136);

  // Brand icon box
  ctx.fillStyle = '#1E3A5F';
  ctx.fillRect(92, 86, 76, 76);
  ctx.strokeStyle = '#60A5FA';
  ctx.lineWidth = 2;
  ctx.strokeRect(92, 86, 76, 76);

  // Geometric book glyph inside box
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(110, 108);
  ctx.lineTo(130, 108);
  ctx.lineTo(130, 144);
  ctx.lineTo(110, 140);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(150, 108);
  ctx.lineTo(130, 108);
  ctx.lineTo(130, 144);
  ctx.lineTo(150, 140);
  ctx.closePath();
  ctx.stroke();

  // Header titles
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(platformName, 190, 118);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ONA TILI VA ADABIYOT FANIDAN TAYYORGARLIK SINOVI NATIJA VARAQASI', 190, 152);

  // Explicit Mock Disclaimer Banner
  ctx.fillStyle = '#FEF2F2';
  ctx.fillRect(88, 224, width - 176, 62);
  ctx.strokeStyle = '#FCA5A5';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(88, 224, width - 176, 62);

  ctx.fillStyle = '#991B1B';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOCK IMTIHON NATIJASI — RASMIY DAVLAT SERTIFIKATI EMAS', width / 2, 262);
  ctx.textAlign = 'left';

  let cursorY = 330;

  // Auto-termination banner if applicable
  if (result.status === 'auto_terminated') {
    ctx.fillStyle = '#FFF1F2';
    ctx.fillRect(88, cursorY, width - 176, 110);
    ctx.strokeStyle = '#E11D48';
    ctx.lineWidth = 2;
    ctx.strokeRect(88, cursorY, width - 176, 110);

    ctx.fillStyle = '#BE123C';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('IMTIHON AVTOMATIK YAKUNLANGAN', 116, cursorY + 42);
    ctx.fillStyle = '#881337';
    ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
    const reasonLines = wrapText(
      ctx,
      `Sabab: ${result.terminationReason || 'Imtihon tartib-intizomi qoidalari buzilgan.'}`,
      width - 232
    );
    reasonLines.slice(0, 2).forEach((line, idx) => {
      ctx.fillText(line, 116, cursorY + 74 + idx * 24);
    });
    cursorY += 140;
  }

  // Candidate Details Card
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(88, cursorY, width - 176, 188);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(88, cursorY, width - 176, 188);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('NOMZODNING F.I.SH.', 118, cursorY + 40);
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${result.candidateLastName} ${result.candidateFirstName}`, 118, cursorY + 80);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('IMTIHON NOMI', 118, cursorY + 124);
  ctx.fillStyle = '#1E293B';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(result.examTitle.slice(0, 62), 118, cursorY + 156);

  // Right column in candidate box
  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('NATIJA RAQAMI', 790, cursorY + 40);
  ctx.fillStyle = '#0B1F3A';
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText(result.resultNumber, 790, cursorY + 76);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('IMTIHON SANASI', 790, cursorY + 124);
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(result.examDate, 790, cursorY + 156);

  cursorY += 226;

  // Stage Scores Section Title
  ctx.fillStyle = '#0B1F3A';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BOSQICHLAR BO‘YICHA NATIJALAR', 88, cursorY);
  cursorY += 20;

  // Table header
  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(88, cursorY, width - 176, 50);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Imtihon bosqichi', 116, cursorY + 32);
  ctx.fillText('To‘plangan ball', 700, cursorY + 32);
  ctx.fillText('Maksimal ball', 950, cursorY + 32);
  cursorY += 50;

  const rows = [
    {
      label: '1-bosqich: Yopiq test (Y-1 va Y-2)',
      score: result.closedTestScore.toFixed(1),
      max: result.closedTestMax.toFixed(1),
    },
    {
      label: '2-bosqich: Ochiq test (Lingvistik va badiiy tahlil)',
      score: result.openTestScore.toFixed(1),
      max: result.openTestMax.toFixed(1),
    },
    {
      label: `3-bosqich: Esse (12 ta rasmiy mezon · ${result.essayWordCount} so‘z)`,
      score: result.essayStatus === 'evaluated' ? result.essayScore.toFixed(1) : 'Tekshirilmoqda',
      max: result.essayMax.toFixed(1),
    },
    {
      label: 'JAMI XOM BALL',
      score: result.rawTotalScore.toFixed(1),
      max: result.rawMaxScore.toFixed(1),
      isTotal: true,
    },
  ];

  rows.forEach((row, idx) => {
    ctx.fillStyle = row.isTotal ? '#EFF6FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(88, cursorY, width - 176, 58);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(88, cursorY, width - 176, 58);

    ctx.fillStyle = row.isTotal ? '#0B1F3A' : '#1E293B';
    ctx.font = row.isTotal ? '700 18px "Plus Jakarta Sans", sans-serif' : '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(row.label, 116, cursorY + 36);

    ctx.font = row.isTotal ? '700 19px "IBM Plex Mono", monospace' : '500 19px "IBM Plex Mono", monospace';
    ctx.fillText(row.score, 700, cursorY + 36);
    ctx.fillText(row.max, 950, cursorY + 36);
    cursorY += 58;
  });

  cursorY += 38;

  // Estimated 100-point score + Estimated Grade Box
  const halfW = (width - 176 - 28) / 2;

  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(88, cursorY, halfW, 164);
  ctx.fillStyle = '#93C5FD';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('100 BALLIK TAXMINIY NATIJA', 118, cursorY + 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 56px "IBM Plex Mono", monospace';
  ctx.fillText(`${result.estimated100Score.toFixed(1)}`, 118, cursorY + 114);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Foiz ko‘rsatkichi: ${result.percentage.toFixed(1)}%`, 118, cursorY + 144);

  const rightBoxX = 88 + halfW + 28;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(rightBoxX, cursorY, halfW, 164);
  ctx.strokeStyle = '#0B1F3A';
  ctx.lineWidth = 2;
  ctx.strokeRect(rightBoxX, cursorY, halfW, 164);

  ctx.fillStyle = '#475569';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TAXMINIY DARAJA', rightBoxX + 30, cursorY + 42);
  ctx.fillStyle = result.status === 'auto_terminated' ? '#BE123C' : '#0B1F3A';
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(result.estimatedGrade, rightBoxX + 30, cursorY + 110);
  ctx.fillStyle = '#64748B';
  ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Oddiy foiz shkalasi asosida hisoblangan (Rasch modeli emas)', rightBoxX + 30, cursorY + 144);

  cursorY += 206;

  // QR Verification Box
  const verifyUrl = `${window.location.origin}/verify/${result.resultNumber}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 220,
    margin: 1,
    color: { dark: '#0B1F3A', light: '#FFFFFF' },
  });

  const qrImg = new Image();
  await new Promise<void>((resolve, reject) => {
    qrImg.onload = () => resolve();
    qrImg.onerror = () => reject(new Error('QR kodni yuklashda xato'));
    qrImg.src = qrDataUrl;
  });

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(88, cursorY, width - 176, 220);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(88, cursorY, width - 176, 220);

  ctx.drawImage(qrImg, 114, cursorY + 20, 180, 180);

  ctx.fillStyle = '#0B1F3A';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ICHKI TEKSHIRUV QR-KODI', 324, cursorY + 54);

  ctx.fillStyle = '#475569';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  const infoLines = wrapText(
    ctx,
    'Ushbu natija varaqasining haqiqiyligini tekshirish uchun QR-kodni skanerlang yoki quyidagi havola orqali platformaning ichki tekshiruv sahifasiga o‘ting:',
    width - 440
  );
  infoLines.forEach((line, i) => {
    ctx.fillText(line, 324, cursorY + 90 + i * 24);
  });

  ctx.fillStyle = '#1D4ED8';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillText(verifyUrl, 324, cursorY + 165);

  ctx.fillStyle = '#64748B';
  ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'Izoh: Mazkur hujjat faqat o‘quv va tayyorgarlik maqsadidagi mock natija hisoblanadi.',
    324,
    cursorY + 195
  );

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${platformName} · Shakllantirilgan vaqt: ${new Date().toLocaleString('uz-UZ')}`,
    88,
    height - 78
  );

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
  pdf.save(`${result.resultNumber}.pdf`);
}
