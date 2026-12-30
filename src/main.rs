#![windows_subsystem = "windows"]
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Rect, Sense, Stroke, Ui};
use lofty::prelude::*;
use std::{fs, io::BufReader, path::PathBuf, sync::mpsc, time::{Duration, Instant}};

const BROWN: Color32 = Color32::from_rgb(0x3B, 0x1C, 0x09);
const BEIGE: Color32 = Color32::from_rgb(0xE9, 0xD1, 0xB9);
const GREEN: Color32 = Color32::from_rgb(0x21, 0x31, 0x20);
const PAPER: Color32 = Color32::from_rgb(0xFA, 0xF6, 0xF1);
const PAGES: [&str; 9] = ["Home", "All Songs", "Albums", "Artists", "Favorites", "Playlists", "Recently Played", "Queue", "Settings"];

struct Track { path: PathBuf, title: String, artist: String, album: String, secs: u64, fav: bool }

#[derive(Default, Clone, Copy)]
struct Spring { x: f32, v: f32 }
impl Spring {
    fn to(&mut self, ui: &Ui, t: f32, w: f32, z: f32) -> f32 {
        let dt = ui.input(|i| i.stable_dt).min(0.033);
        self.v += (w * w * (t - self.x) - 2.0 * z * w * self.v) * dt;
        self.x += self.v * dt;
        if (t - self.x).abs() > 0.001 || self.v.abs() > 0.01 { ui.ctx().request_repaint(); } else { self.x = t; self.v = 0.0; }
        self.x
    }
}

fn read_track(path: PathBuf, fav: bool) -> Track {
    let name = |p: Option<&std::ffi::OsStr>| p.map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let mut t = Track { title: name(path.file_stem()), artist: "Unknown artist".into(),
        album: name(path.parent().and_then(|p| p.file_name())), secs: 0, fav, path };
    if let Ok(f) = lofty::read_from_path(&t.path) {
        t.secs = f.properties().duration().as_secs();
        if let Some(tag) = f.primary_tag().or_else(|| f.first_tag()) {
            if let Some(s) = tag.title() { t.title = s.into_owned(); }
            if let Some(s) = tag.artist() { t.artist = s.into_owned(); }
            if let Some(s) = tag.album() { t.album = s.into_owned(); }
        }
    }
    t
}

fn data_file() -> PathBuf {
    let d = PathBuf::from(std::env::var_os("APPDATA").unwrap_or_else(|| ".".into())).join("Chroma");
    let _ = fs::create_dir_all(&d);
    d.join("data.txt")
}

fn vinyl(p: &egui::Painter, c: egui::Pos2, r: f32, a: f32) {
    p.circle_filled(c, r, BROWN.gamma_multiply(a));
    for k in [0.85, 0.7, 0.55] { p.circle_stroke(c, r * k, Stroke::new(1.0, BEIGE.gamma_multiply(a * 0.25))); }
    p.circle_filled(c, r * 0.36, BEIGE.gamma_multiply(a));
    p.circle_filled(c, r * 0.08, GREEN.gamma_multiply(a));
}

fn icon_button(ui: &mut Ui, kind: u8) -> bool {
    let (r, resp) = ui.allocate_exact_size(vec2(36.0, 36.0), Sense::click());
    let (p, c, s) = (ui.painter(), r.center(), Stroke::new(1.3, BROWN));
    if resp.hovered() { p.circle_filled(c, 18.0, BEIGE); }
    let line = |a: (f32, f32), b: (f32, f32)| p.line_segment([c + vec2(a.0, a.1), c + vec2(b.0, b.1)], s);
    match kind {
        0 => { line((-7.0, -7.0), (-7.0, 7.0)); line((7.0, -7.0), (-4.0, 0.0)); line((-4.0, 0.0), (7.0, 7.0)); line((7.0, 7.0), (7.0, -7.0)); }
        1 => { line((-5.0, -8.0), (8.0, 0.0)); line((8.0, 0.0), (-5.0, 8.0)); line((-5.0, 8.0), (-5.0, -8.0)); }
        2 => { line((-4.0, -8.0), (-4.0, 8.0)); line((4.0, -8.0), (4.0, 8.0)); }
        _ => { line((7.0, -7.0), (7.0, 7.0)); line((-7.0, -7.0), (4.0, 0.0)); line((4.0, 0.0), (-7.0, 7.0)); line((-7.0, 7.0), (-7.0, -7.0)); }
    }
    resp.clicked()
}

// Elastic slider: the track stretches when dragged past an end, then springs back.
fn elastic(ui: &mut Ui, val: &mut f32, width: f32, s: &mut Spring) -> egui::Response {
    let (r, resp) = ui.allocate_exact_size(vec2(width, 24.0), Sense::click_and_drag());
    let (a, b) = (r.left() + 14.0, r.right() - 14.0);
    let mut over = 0.0;
    if let Some(m) = resp.interact_pointer_pos() {
        *val = ((m.x - a) / (b - a)).clamp(0.0, 1.0);
        over = ((m.x - b).max(0.0) + (m.x - a).min(0.0)).clamp(-40.0, 40.0) * 0.3;
    }
    let o = s.to(ui, over, 25.0, 0.42);
    let h = if resp.hovered() || resp.dragged() { 4.0 } else { 2.5 };
    let bar = Rect::from_min_max(pos2(a + o.min(0.0), r.center().y - h), pos2(b + o.max(0.0), r.center().y + h));
    ui.painter().rect_filled(bar, h, BEIGE);
    let mut fill = bar; fill.set_right(bar.left() + bar.width() * *val);
    ui.painter().rect_filled(fill, h, GREEN);
    resp
}

struct App {
    tracks: Vec<Track>, folders: Vec<PathBuf>, queue: Vec<usize>, at: usize,
    audio: Option<(rodio::OutputStream, rodio::OutputStreamHandle)>, sink: Option<rodio::Sink>,
    page: usize, search: String, vol: f32, note: String, start: Instant, pick: usize,
    rx: mpsc::Receiver<Track>, tx: mpsc::Sender<Track>,
    nav: [Spring; 9], shuffle: bool, repeat: u8, dark: bool, sleep: Option<Instant>, recent: Vec<PathBuf>, restore: Vec<PathBuf>,
    lists: std::collections::BTreeMap<String, Vec<PathBuf>>, name: String, lyrics: Vec<(Option<f32>, String)>, show_lyrics: bool, car: Spring, strips: Vec<Spring>, seek: Spring, vs: Spring,
}

impl App {
    fn new() -> Self {
        let (tx, rx) = mpsc::channel();
        let mut a = App { tracks: vec![], folders: vec![], queue: vec![], at: 0, audio: rodio::OutputStream::try_default().ok(), sink: None,
            page: 0, search: String::new(), vol: 0.8, note: String::new(), start: Instant::now(), pick: 0, rx, tx,
            nav: Default::default(), shuffle: false, repeat: 0, dark: false, sleep: None, recent: vec![], restore: vec![], lists: Default::default(), name: String::new(), lyrics: vec![], show_lyrics: false, car: Default::default(), strips: vec![], seek: Default::default(), vs: Default::default() };
        let mut favs = vec![];
        for l in fs::read_to_string(data_file()).unwrap_or_default().lines() {
            if let Some(p) = l.strip_prefix("D\t") { a.folders.push(p.into()); }
            if let Some(p) = l.strip_prefix("F\t") { favs.push(PathBuf::from(p)); }
            if let Some(p) = l.strip_prefix("H\t") { a.recent.push(p.into()); }
            if let Some(p) = l.strip_prefix("Q\t") { a.restore.push(p.into()); }
            if let Some((n, p)) = l.strip_prefix("P\t").and_then(|x| x.split_once('\t')) { a.lists.entry(n.into()).or_default().push(p.into()); }
            if l == "DARK" { a.dark = true; }
        }
        a.scan(a.folders.clone(), favs);
        a
    }
    // Only folders the user picked are scanned, off the UI thread.
    fn scan(&self, dirs: Vec<PathBuf>, favs: Vec<PathBuf>) {
        let tx = self.tx.clone();
        std::thread::spawn(move || for d in dirs {
            for e in walkdir::WalkDir::new(d).into_iter().flatten() {
                let ext = e.path().extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
                if ["mp3", "flac", "wav", "m4a", "aac", "ogg", "oga"].contains(&ext.as_str()) {
                    let p = e.into_path(); let fav = favs.contains(&p);
                    if tx.send(read_track(p, fav)).is_err() { return; }
                }
            }
        });
    }
    fn save(&mut self) {
        let mut s = String::new();
        for d in &self.folders { s += &format!("D\t{}\n", d.display()); }
        for t in self.tracks.iter().filter(|t| t.fav) { s += &format!("F\t{}\n", t.path.display()); }
        for p in &self.recent { s += &format!("H\t{}\n", p.display()); }
        let q = if self.restore.is_empty() { self.queue.iter().map(|&i| self.tracks[i].path.clone()).collect() } else { self.restore.clone() };
        for p in q { s += &format!("Q\t{}\n", p.display()); }
        for (n, v) in &self.lists { for p in v { s += &format!("P\t{n}\t{}\n", p.display()); } }
        if self.dark { s += "DARK\n"; }
        let f = data_file(); let tmp = f.with_extension("tmp");
        if fs::write(&tmp, s).and_then(|_| fs::rename(&tmp, &f)).is_err() { self.note = "Could not save".into(); }
    }
    fn play(&mut self, at: usize) {
        let Some(&i) = self.queue.get(at) else { self.sink = None; return };
        self.at = at; self.sink = None; self.note.clear(); self.restore.clear();
        let path = self.tracks[i].path.clone();
        self.lyrics = fs::read_to_string(path.with_extension("lrc")).unwrap_or_default().lines().map(|l| {
            let timed = l.strip_prefix('[').and_then(|x| x.split_once(']')).and_then(|(t, text)| {
                let (m, sec) = t.split_once(':')?;
                Some((Some(m.parse::<f32>().ok()? * 60.0 + sec.parse::<f32>().ok()?), text.to_string()))
            });
            timed.unwrap_or((None, l.to_string()))
        }).collect();
        self.recent.retain(|p| p != &path); self.recent.insert(0, path); self.recent.truncate(50);
        self.save();
        let Some((_, h)) = &self.audio else { self.note = "No audio device".into(); return };
        let src = fs::File::open(&self.tracks[i].path).ok().and_then(|f| rodio::Decoder::new(BufReader::new(f)).ok());
        match (src, rodio::Sink::try_new(h)) {
            (Some(src), Ok(s)) => { s.set_volume(self.vol); s.append(src); self.sink = Some(s); }
            _ => self.note = format!("Cannot play {}", self.tracks[i].title),
        }
    }
    fn toggle(&mut self) {
        match &self.sink { Some(s) if s.is_paused() => s.play(), Some(s) => s.pause(), None => self.play(self.at) }
    }
    fn next(&mut self, auto: bool) {
        let n = self.queue.len();
        if n == 0 { self.sink = None; return; }
        if auto && self.repeat == 2 { self.play(self.at); }
        else if self.shuffle && n > 1 {
            let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.subsec_nanos() as usize / 1000);
            self.play((self.at + 1 + t % (n - 1)) % n);
        } else if self.at + 1 < n { self.play(self.at + 1); }
        else if self.repeat == 1 { self.play(0); }
        else { self.sink = None; }
    }
    fn reset(&mut self) { self.queue.clear(); self.restore.clear(); self.sink = None; self.at = 0; }
    fn find(&self, paths: &[PathBuf]) -> Vec<usize> { paths.iter().filter_map(|p| self.tracks.iter().position(|t| &t.path == p)).collect() }
    fn list(&mut self, ui: &mut Ui, ids: Vec<usize>) {
        egui::ScrollArea::vertical().show_rows(ui, 28.0, ids.len(), |ui, range| for n in range {
            let i = ids[n];
            ui.horizontal(|ui| {
                if ui.selectable_label(self.tracks[i].fav, "♥").clicked() { self.tracks[i].fav ^= true; self.save(); }
                if ui.button("+").on_hover_text("Add to queue").clicked() { self.restore.clear(); self.queue.push(i); self.save(); }
                if self.page == 7 {
                    if ui.button("↑").clicked() && n > 0 && n < self.queue.len() { self.queue.swap(n, n - 1); if self.at == n { self.at -= 1 } else if self.at == n - 1 { self.at += 1 } self.save(); }
                    if ui.button("×").clicked() && n < self.queue.len() && n != self.at { self.queue.remove(n); if n < self.at { self.at -= 1 } self.save(); }
                }
                let t = &self.tracks[i];
                let text = format!("{}  ·  {}  ·  {}:{:02}", t.title, t.artist, t.secs / 60, t.secs % 60);
                if ui.selectable_label(self.queue.get(self.at) == Some(&i), text).clicked() {
                    if self.page == 7 { self.play(n); } else { self.queue = ids.clone(); self.play(n); }
                }
            });
        });
    }
    fn albums(&self) -> Vec<(String, Vec<usize>)> {
        let mut m = std::collections::BTreeMap::<(String, String), Vec<usize>>::new();
        for (i, t) in self.tracks.iter().enumerate() { m.entry((t.album.clone(), t.artist.clone())).or_default().push(i); }
        m.into_iter().map(|((a, by), v)| (format!("{a}\n{by}"), v)).collect()
    }
    fn carousel(&mut self, ui: &mut Ui) {
        let al = self.albums();
        if al.is_empty() { ui.label("No music yet. Open Settings and add a music folder."); return; }
        self.pick = self.pick.min(al.len() - 1);
        let (r, resp) = ui.allocate_exact_size(vec2(ui.available_width(), 260.0), Sense::click());
        let pos = self.car.to(ui, self.pick as f32, 15.0, 0.78);
        let mut order: Vec<usize> = (self.pick.saturating_sub(3)..(self.pick + 4).min(al.len())).collect();
        order.sort_by_key(|&i| std::cmp::Reverse((i as i64 - self.pick as i64).abs()));
        let p = ui.painter_at(r);
        for i in order {
            let d = i as f32 - pos;
            let k = 1.0 / (1.0 + d.abs() * 0.3);
            let card = Rect::from_center_size(r.center() + vec2(d * 120.0 * k.sqrt(), 0.0), vec2(190.0, 220.0) * k);
            p.rect(card, 10.0, BEIGE, Stroke::new(1.0, PAPER));
            vinyl(&p, card.center() - vec2(0.0, 22.0 * k), 60.0 * k, 1.0);
            p.text(card.center_bottom() - vec2(0.0, 30.0 * k), Align2::CENTER_CENTER, &al[i].0, FontId::proportional(13.0 * k), BROWN);
        }
        if let Some(m) = resp.interact_pointer_pos().filter(|_| resp.clicked()) {
            let dx = m.x - r.center().x;
            if dx < -95.0 { self.pick = self.pick.saturating_sub(1); }
            else if dx > 95.0 { self.pick += 1; }
            else { self.queue = al[self.pick].1.clone(); self.play(0); }
        }
    }
    fn accordion(&mut self, ui: &mut Ui) {
        let al = self.albums();
        self.strips.resize(al.len(), Spring::default());
        egui::ScrollArea::horizontal().show(ui, |ui| { ui.horizontal(|ui| {
            for (n, (name, ids)) in al.iter().enumerate() {
                let w = 46.0 + 180.0 * self.strips[n].x.max(0.0);
                let (r, resp) = ui.allocate_exact_size(vec2(w, 300.0), Sense::click());
                self.strips[n].to(ui, if resp.hovered() { 1.0 } else { 0.0 }, 15.0, 0.78);
                let p = ui.painter_at(r);
                p.rect_filled(r, 12.0, BEIGE);
                vinyl(&p, r.center(), 70.0, 1.0);
                if self.strips[n].x > 0.6 { p.text(r.center_bottom() - vec2(0.0, 40.0), Align2::CENTER_CENTER, name, FontId::proportional(14.0), BROWN); }
                if resp.clicked() { self.queue = ids.clone(); self.play(0); }
            }
        }); });
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _: &mut eframe::Frame) {
        while let Ok(t) = self.rx.try_recv() {
            if !self.tracks.iter().any(|x| x.path == t.path) { self.tracks.push(t); }
            if !self.restore.is_empty() { self.queue = self.find(&self.restore); }
        }
        let mut v = if self.dark { egui::Visuals::dark() } else { egui::Visuals::light() };
        v.panel_fill = if self.dark { Color32::from_rgb(0x1C, 0x12, 0x0C) } else { PAPER };
        v.override_text_color = Some(if self.dark { PAPER } else { BROWN });
        v.selection.bg_fill = if self.dark { GREEN } else { BEIGE };
        v.selection.stroke = Stroke::new(1.0, if self.dark { BEIGE } else { GREEN });
        ctx.set_visuals(v);
        if self.sleep.is_some_and(|t| Instant::now() >= t) { self.sleep = None; if let Some(s) = &self.sink { s.pause(); } }
        ctx.request_repaint_after(Duration::from_millis(250));
        let el = self.start.elapsed().as_secs_f32();
        if el < 1.8 {
            // Intro: a glass slab holding the vinyl, with a light sweep.
            egui::CentralPanel::default().show(ctx, |ui| {
                let a = (el * 2.0).min(1.0) * ((1.8 - el) * 3.0).min(1.0);
                let c = ui.max_rect().center();
                let slab = Rect::from_center_size(c, vec2(190.0, 190.0) * (0.93 + 0.07 * a));
                let p = ui.painter();
                p.rect(slab, 40.0, BEIGE.gamma_multiply(a * 0.55), Stroke::new(2.0, Color32::WHITE.gamma_multiply(a)));
                vinyl(p, c, 62.0, a);
                let x = slab.left() + slab.width() * (el / 1.4);
                p.with_clip_rect(slab.shrink(8.0)).line_segment([pos2(x + 30.0, slab.top()), pos2(x - 30.0, slab.bottom())], Stroke::new(18.0, Color32::from_white_alpha((70.0 * a) as u8)));
                p.text(c + vec2(0.0, 130.0), Align2::CENTER_CENTER, "Chroma", FontId::proportional(28.0), BROWN.gamma_multiply(a));
            });
            ctx.request_repaint();
            return;
        }
        if !ctx.wants_keyboard_input() && ctx.input(|i| i.key_pressed(egui::Key::Space)) { self.toggle(); }
        if self.sink.as_ref().is_some_and(|s| s.empty()) {
            self.next(true);
        }
        egui::TopBottomPanel::bottom("player").show(ctx, |ui| {
            let now = self.queue.get(self.at).map(|&i| (self.tracks[i].title.clone(), self.tracks[i].secs));
            let (title, secs) = now.unwrap_or(("Nothing playing".into(), 0));
            let pos = self.sink.as_ref().map_or(0, |s| s.get_pos().as_secs());
            ui.label(if self.note.is_empty() { &title } else { &self.note });
            ui.horizontal(|ui| {
                if icon_button(ui, 0) { self.play(self.at.saturating_sub(1)); }
                let playing = self.sink.as_ref().is_some_and(|s| !s.is_paused());
                if icon_button(ui, if playing { 2 } else { 1 }) { self.toggle(); }
                if icon_button(ui, 3) { self.next(false); }
                ui.toggle_value(&mut self.shuffle, "Shuffle");
                if ui.button(["Repeat: off", "Repeat: all", "Repeat: one"][self.repeat as usize]).clicked() { self.repeat = (self.repeat + 1) % 3; }
                ui.toggle_value(&mut self.show_lyrics, "Lyrics");
                let left = self.sleep.map(|t| t.saturating_duration_since(Instant::now()).as_secs() / 60 + 1);
                ui.menu_button(left.map_or("Sleep".into(), |m| format!("Sleep {m}m")), |ui| {
                    for m in [15, 30, 60] { if ui.button(format!("{m} minutes")).clicked() { self.sleep = Some(Instant::now() + Duration::from_secs(m * 60)); ui.close_menu(); } }
                    if ui.button("Off").clicked() { self.sleep = None; ui.close_menu(); }
                });
            });
            ui.horizontal(|ui| {
                let mut f = pos as f32 / secs.max(1) as f32;
                let r = elastic(ui, &mut f, (ui.available_width() - 250.0).max(100.0), &mut self.seek);
                if r.drag_stopped() || r.clicked() {
                    if let Some(s) = &self.sink { if s.try_seek(Duration::from_secs_f32(f * secs as f32)).is_err() { self.note = "Cannot seek this file".into(); } }
                }
                ui.label(format!("{}:{:02}  Vol", pos / 60, pos % 60));
                elastic(ui, &mut self.vol, 120.0, &mut self.vs);
                if let Some(s) = &self.sink { s.set_volume(self.vol); }
            });
        });
        let now = self.sink.as_ref().map_or(0.0, |s| s.get_pos().as_secs_f32());
        egui::Window::new("Lyrics").open(&mut self.show_lyrics).vscroll(true).show(ctx, |ui| {
            if self.lyrics.is_empty() { ui.label("Put a .lrc file with the same name next to the song."); }
            let active = self.lyrics.iter().rposition(|l| l.0.is_some_and(|t| t <= now));
            for (n, (t, text)) in self.lyrics.iter().enumerate() {
                if ui.selectable_label(active == Some(n), text).clicked() { if let (Some(t), Some(s)) = (t, &self.sink) { let _ = s.try_seek(Duration::from_secs_f32(*t)); } }
            }
        });
        egui::SidePanel::left("nav").exact_width(160.0).resizable(false).show(ctx, |ui| {
            ui.heading("Chroma");
            for (n, name) in PAGES.iter().enumerate() {
                // Staggered menu: each item slides in a little after the one above.
                let x = self.nav[n].to(ui, if el > 1.85 + n as f32 * 0.07 { 1.0 } else { 0.0 }, 15.0, 0.78);
                ui.horizontal(|ui| {
                    ui.add_space((x * 20.0 - 16.0).max(0.0));
                    if ui.selectable_label(self.page == n, egui::RichText::new(*name).size(17.0)).clicked() { self.page = n; }
                });
            }
            if el < 3.0 { ui.ctx().request_repaint(); }
        });
        egui::CentralPanel::default().show(ctx, |ui| {
            ui.heading(PAGES[self.page]);
            match self.page {
                0 => self.carousel(ui),
                2 => self.accordion(ui),
                3 => {
                    let names: std::collections::BTreeSet<String> = self.tracks.iter().map(|t| t.artist.clone()).collect();
                    egui::ScrollArea::vertical().show(ui, |ui| for a in names { if ui.button(&a).clicked() { self.search = a; self.page = 1; } });
                }
                5 => {
                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut self.name).hint_text("Playlist name"));
                        if ui.button("Save queue as playlist").clicked() && !self.name.trim().is_empty() && !self.queue.is_empty() {
                            let v = self.queue.iter().map(|&i| self.tracks[i].path.clone()).collect();
                            self.lists.insert(std::mem::take(&mut self.name), v); self.save();
                        }
                    });
                    for (n, paths) in self.lists.clone() {
                        ui.horizontal(|ui| {
                            ui.label(format!("{n} ({})", paths.len()));
                            if ui.button("Play").clicked() { self.queue = self.find(&paths); self.play(0); }
                            ui.menu_button("Delete", |ui| if ui.button("Yes, delete playlist").clicked() { self.lists.remove(&n); self.save(); ui.close_menu(); });
                        });
                    }
                }
                6 => {
                    if ui.button("Clear history").clicked() { self.recent.clear(); self.save(); }
                    let ids = self.find(&self.recent); self.list(ui, ids);
                }
                7 => { if ui.button("Clear queue").clicked() { self.reset(); self.save(); } self.list(ui, self.queue.clone()); }
                8 => {
                    if ui.checkbox(&mut self.dark, "Dark theme").changed() { self.save(); }
                    if ui.button("Rescan folders").clicked() {
                        self.reset(); self.tracks.retain(|t| t.path.exists());
                        let favs = self.tracks.iter().filter(|t| t.fav).map(|t| t.path.clone()).collect();
                        self.scan(self.folders.clone(), favs);
                    }
                    if ui.button("Add music folder").clicked() {
                        if let Some(d) = rfd::FileDialog::new().pick_folder() {
                            let favs = vec![];
                            self.scan(vec![d.clone()], favs);
                            if !self.folders.contains(&d) { self.folders.push(d); self.save(); }
                        }
                    }
                    for d in self.folders.clone() {
                        ui.horizontal(|ui| {
                            ui.label(d.display().to_string());
                            if ui.button("Remove").clicked() { self.reset(); self.folders.retain(|x| x != &d); self.tracks.retain(|t| !t.path.starts_with(&d)); self.save(); }
                        });
                    }
                }
                p => {
                    ui.add(egui::TextEdit::singleline(&mut self.search).hint_text("Search"));
                    let q = self.search.to_lowercase();
                    let ids = (0..self.tracks.len()).filter(|&i| { let t = &self.tracks[i];
                        (p != 4 || t.fav) && format!("{} {} {}", t.title, t.artist, t.album).to_lowercase().contains(&q) }).collect();
                    self.list(ui, ids);
                }
            }
        });
    }
}

fn main() -> eframe::Result<()> {
    let rgba = (0..64 * 64).flat_map(|i| {
        let d = (((i % 64) as f32 - 31.5).powi(2) + ((i / 64) as f32 - 31.5).powi(2)).sqrt();
        if d < 3.0 { GREEN.to_array() } else if d < 11.0 { BEIGE.to_array() } else if d < 31.0 { BROWN.to_array() } else { [0; 4] }
    }).collect();
    let opts = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([960.0, 640.0]).with_min_inner_size([720.0, 480.0])
            .with_icon(egui::IconData { rgba, width: 64, height: 64 }),
        ..Default::default()
    };
    eframe::run_native("Chroma", opts, Box::new(|cc| {
        Box::new({ let _ = cc; App::new() })
    }))
}
