export interface WebsiteTemplate {
  id: string;
  label: string;
  name: string;
  examplePrompt: string;
  designGuidance: string;
}

export const WEBSITE_TEMPLATES: WebsiteTemplate[] = [
  {
    id: "landing",
    label: "🏪 Landing Page Bisnis",
    name: "Landing Page Bisnis / UMKM",
    examplePrompt:
      "Toko kelontong modern 'Warung Berkah', buka 06.00-22.00, sedia sembako & antar gratis area sekitar, tombol order WhatsApp",
    designGuidance:
      "Gunakan struktur landing page konversi tinggi: sticky navbar, hero section dengan headline kuat & CTA WhatsApp/order, section keunggulan (3-4 kartu), katalog produk/layanan dengan harga, testimoni pelanggan, FAQ interaktif (accordion), dan footer lengkap dengan jam buka & kontak.",
  },
  {
    id: "portfolio",
    label: "💼 Portofolio Pribadi",
    name: "Portofolio Pribadi",
    examplePrompt:
      "Portofolio Dimas Pratama, UI/UX Designer & Web Developer asal Bandung, tampilkan 4 proyek unggulan, keahlian, dan form kontak",
    designGuidance:
      "Gunakan desain editorial modern & bersih: hero dengan nama, role, bio singkat, dan tombol unduh CV / hubungi saya; section keahlian/tech stack dengan badge rapi; galeri proyek unggulan dengan filter kategori interaktif (JavaScript); ringkasan pengalaman/timeline; dan section kontak dengan form interaktif.",
  },
  {
    id: "undangan",
    label: "💌 Undangan Digital",
    name: "Undangan Digital (Pernikahan / Acara)",
    examplePrompt:
      "Undangan pernikahan Raka & Nisa, Minggu 20 Desember 2026 di Gedung Graha Melati Jakarta, tema sage green & emas elegan",
    designGuidance:
      "Buat undangan digital mobile-first yang sangat estetik: layar pembuka (cover overlay) dengan tombol 'Buka Undangan' yang menutup cover dengan animasi halus; nama mempelai/acara dengan tipografi serif elegan; countdown timer real-time (JavaScript); detail jadwal Akad & Resepsi + tombol buka Google Maps; cerita singkat/galeri dekoratif; bagian Amplop Digital dengan tombol 'Salin Nomor Rekening' (clipboard JS); dan form ucapan & konfirmasi kehadiran (RSVP) yang langsung menambah ucapan ke daftar di halaman.",
  },
  {
    id: "linkbio",
    label: "🔗 Link-in-Bio",
    name: "Link-in-Bio (Ala Linktree)",
    examplePrompt:
      "Link-in-bio untuk kreator konten kopi @kopi.nusa, ada link Instagram, TikTok, YouTube, Katalog Biji Kopi, dan WhatsApp bisnis",
    designGuidance:
      "Buat tampilan mobile-first terpusat (max-w-md) dengan latar gradien estetik, avatar SVG/inisial rapi, nama & bio singkat dengan badge verifikasi, deretan tombol link interaktif dengan ikon SVG & efek hover/tekan halus, satu kartu sorotan (featured link/promo), dan tombol salin tautan profil.",
  },
  {
    id: "menu",
    label: "🍽️ Menu Kafe / Resto",
    name: "Menu Kafe / Restoran",
    examplePrompt:
      "Kafe 'Senja Kopi', tema hangat dark espresso, kategori Kopi, Non-Kopi, dan Pastry lengkap dengan harga & keranjang order ke WhatsApp",
    designGuidance:
      "Buat katalog menu interaktif: header atmosferik dengan jam buka & lokasi; tab filter kategori menu yang berfungsi nyata (JavaScript); daftar item menu dengan deskripsi singkat, badge best-seller, dan harga; serta fitur mini-keranjang/kalkulator pesanan sederhana yang bisa menghasilkan ringkasan pesanan untuk dikirim ke WhatsApp.",
  },
  {
    id: "company",
    label: "🏢 Company Profile",
    name: "Company Profile",
    examplePrompt:
      "PT Nusantara Logistik Mandiri, jasa pengiriman kargo darat & laut seluruh Indonesia, tampilkan layanan, angka statistik, klien, dan form penawaran",
    designGuidance:
      "Buat company profile korporat yang kredibel & modern: hero profesional dengan proposisi nilai utama, bar statistik perusahaan (tahun pengalaman, klien, jangkauan), section Tentang Kami & Visi Misi, daftar layanan utama, keunggulan kompetitif, dan form permintaan penawaran/konsultasi.",
  },
];

export function getTemplateById(id?: string): WebsiteTemplate | undefined {
  if (!id) return undefined;
  return WEBSITE_TEMPLATES.find((t) => t.id === id);
}
