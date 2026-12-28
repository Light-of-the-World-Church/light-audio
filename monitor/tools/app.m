// app.m: "Светлина - Аудио" for the Mac: its own window around the monitor's page.
// The watching runs apart from the window: macOS (launchd) keeps this same program running with --guard, without a window, and it keeps the monitor running.
// The window only shows it, so Quit leaves the watching and the diary going. "Спри наблюдението…" in the menu really stops it.
// Nothing here starts by itself at login: the job lives until the Mac is restarted or the user logs out, and opening the window starts it again.
// Quiet notifications: while this program is open (its window may be closed), a new „спешно“ or „внимание“ is shown by macOS without a sound. They are switched off in the menu.
// Settings come from Info.plist (written by build-app.sh). SVETLINA_TEST=<png>: no window on screen, saves a picture and quits.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>
@interface App : NSObject <NSApplicationDelegate, WKNavigationDelegate, UNUserNotificationCenterDelegate>
@property NSWindow *win; @property WKWebView *web; @property NSString *page, *shot; @property int misses, ticks; @property BOOL loaded, asking, stopped, busy, seeded; @property NSMutableDictionary *told; @property id term;
@end
@implementation App
static id cfg(NSString *k) { return [NSBundle.mainBundle objectForInfoDictionaryKey:k]; }

// ---------- the guard: no window ----------
static NSTask *kid; static BOOL leaving; static int fails; static id awake; static dispatch_source_t term;
static void startMonitor(void) {
  if (leaving) return; NSTask *t = [NSTask new]; t.executableURL = [NSURL fileURLWithPath:@"/usr/bin/nice"]; t.currentDirectoryURL = [NSURL fileURLWithPath:cfg(@"SVDir")];
  t.arguments = [@[@"-n", @"10", cfg(@"SVNode"), @"--disable-warning=ExperimentalWarning", @"server.mjs"] arrayByAddingObjectsFromArray:cfg(@"SVArgs")]; t.standardInput = NSFileHandle.fileHandleWithNullDevice;
  NSString *log = cfg(@"SVLog"); NSFileManager *fm = NSFileManager.defaultManager; if ([[fm attributesOfItemAtPath:log error:nil] fileSize] > 1000000) [fm removeItemAtPath:log error:nil]; if (![fm fileExistsAtPath:log]) [fm createFileAtPath:log contents:nil attributes:nil];
  NSFileHandle *h = [NSFileHandle fileHandleForWritingAtPath:log]; if (h) { [h seekToEndOfFile]; t.standardOutput = h; t.standardError = h; }
  NSDate *from = NSDate.date; void (^again)(int) = ^(int code) { if (leaving) return; BOOL fine = code == 0 && -from.timeIntervalSinceNow > 5; fails = fine || -from.timeIntervalSinceNow > 60 ? 0 : fails + 1; dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(fine ? .3 : MIN(30, 3 * fails)) * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ startMonitor(); }); };
  t.terminationHandler = ^(NSTask *x) { int c = x.terminationStatus; dispatch_async(dispatch_get_main_queue(), ^{ again(c); }); };
  NSError *e = nil; if ([t launchAndReturnError:&e]) kid = t; else { NSLog(@"%@", e); again(1); }
}
static int guard(void) {
  awake = [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiatedAllowingIdleSystemSleep reason:@"keeps the monitor running"];
  signal(SIGTERM, SIG_IGN); term = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, SIGTERM, 0, dispatch_get_main_queue());
  dispatch_source_set_event_handler(term, ^{ leaving = YES; if (kid.isRunning) { [kid terminate]; for (int i = 0; i < 80 && kid.isRunning; i++) usleep(100000); } exit(0); }); dispatch_resume(term); // it closes its connections and its diary first
  startMonitor(); dispatch_main();
}
static NSString *label(void) { return [NSString stringWithFormat:@"local.church.svetlina.watch-%@", cfg(@"SVPort")]; }
static int ctl(NSArray *a) { NSTask *t = [NSTask new]; t.executableURL = [NSURL fileURLWithPath:@"/bin/launchctl"]; t.arguments = a; t.standardOutput = t.standardError = NSFileHandle.fileHandleWithNullDevice; if (![t launchAndReturnError:nil]) return -1; [t waitUntilExit]; return t.terminationStatus; }
static NSString *domain(void) { return [NSString stringWithFormat:@"gui/%d", getuid()]; }
static NSString *job(void) { return [NSString stringWithFormat:@"%@/%@", domain(), label()]; }
static void startWatch(void) { // asks macOS to keep the guard running. If the same job is already there, it is only woken up.
  NSString *file = [[cfg(@"SVLog") stringByDeletingLastPathComponent] stringByAppendingPathComponent:[label() stringByAppendingString:@".plist"]];
  NSDictionary *want = @{ @"Label": label(), @"ProgramArguments": @[NSBundle.mainBundle.executablePath, @"--guard"], @"RunAtLoad": @YES, @"KeepAlive": @YES, @"ThrottleInterval": @5, @"ExitTimeOut": @15, @"ProcessType": @"Interactive" };
  if (ctl(@[@"print", job()]) == 0) { if ([[NSDictionary dictionaryWithContentsOfFile:file] isEqual:want]) { ctl(@[@"kickstart", job()]); return; } ctl(@[@"bootout", job()]); }
  [want writeToURL:[NSURL fileURLWithPath:file] error:nil]; for (int i = 0; i < 5 && ctl(@[@"bootstrap", domain(), file]) != 0; i++) sleep(2);
}

- (void)say:(NSString *)t { [self.web loadHTMLString:[NSString stringWithFormat:@"<body style='background:#1b1e20;color:#e9ecea;font:18px/1.5 -apple-system;display:grid;place-items:center;height:90vh;text-align:center'><p style='max-width:32em'>%@</p>", t] baseURL:nil]; }
- (void)watch { if (self.busy) return; self.busy = YES; dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ startWatch(); dispatch_async(dispatch_get_main_queue(), ^{ self.busy = NO; }); }); }
- (void)stopWatch:(id)s {
  if (self.stopped) { self.stopped = NO; self.misses = 0; [self say:@"Пускам…"]; [self watch]; return; }
  NSAlert *a = [NSAlert new]; a.messageText = @"Да спра ли наблюдението?"; a.informativeText = @"Докато е спряно, нищо не се записва в дневника. Пултовете и звукът не се променят."; [a addButtonWithTitle:@"Спри наблюдението"]; [a addButtonWithTitle:@"Отказ"]; if ([a runModal] != NSAlertFirstButtonReturn) return;
  self.stopped = YES; self.loaded = NO; [self say:@"Наблюдението е спряно.<br>Пуска се от менюто „Светлина - Аудио“ → „Пусни наблюдението“."]; dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ ctl(@[@"bootout", job()]); });
}
- (BOOL)validateMenuItem:(NSMenuItem *)i { if (i.action == @selector(toggleNotes:)) i.state = self.notes ? NSControlStateValueOn : NSControlStateValueOff; if (i.action == @selector(stopWatch:)) i.title = self.stopped ? @"Пусни наблюдението" : @"Спри наблюдението…"; return YES; }
// ---------- quiet notifications ----------
- (BOOL)notes { return ![NSUserDefaults.standardUserDefaults boolForKey:@"notes-off"]; }
- (void)ask { if (self.shot || !self.notes) return; UNUserNotificationCenter *c = UNUserNotificationCenter.currentNotificationCenter; c.delegate = self; [c requestAuthorizationWithOptions:UNAuthorizationOptionAlert completionHandler:^(BOOL ok, NSError *e) { if (e) NSLog(@"notifications: %@", e.localizedDescription); }]; }
- (void)toggleNotes:(id)s { [NSUserDefaults.standardUserDefaults setBool:self.notes forKey:@"notes-off"]; self.seeded = NO; [self ask]; }
- (void)tell:(NSDictionary *)a {
  if (self.shot) { fprintf(stderr, "NOTE %s\n", [a[@"title"] UTF8String]); return; } // a test only writes it down
  UNMutableNotificationContent *c = [UNMutableNotificationContent new]; c.title = [a[@"level"] isEqual:@"crit"] ? @"Спешно" : @"Внимание"; c.body = [NSString stringWithFormat:@"%@\n%@", a[@"title"], a[@"where"] ?: @""]; // no sound: this Mac plays into the hall
  [UNUserNotificationCenter.currentNotificationCenter addNotificationRequest:[UNNotificationRequest requestWithIdentifier:a[@"id"] content:c trigger:nil] withCompletionHandler:nil];
}
- (void)alerts { // what was already open when the program started is not news; the same thing is told again only after ten minutes without it
  if (!self.notes) return; NSURLRequest *r = [NSURLRequest requestWithURL:[NSURL URLWithString:[self.page stringByAppendingString:@"/api/alerts"]] cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:3];
  [[NSURLSession.sharedSession dataTaskWithRequest:r completionHandler:^(NSData *d, NSURLResponse *res, NSError *err) { if (err || !d || ((NSHTTPURLResponse *)res).statusCode != 200) return; NSDictionary *o = [NSJSONSerialization JSONObjectWithData:d options:0 error:nil];
    if (![o isKindOfClass:NSDictionary.class] || ![o[@"ready"] boolValue] || ![o[@"alerts"] isKindOfClass:NSArray.class]) return; dispatch_async(dispatch_get_main_queue(), ^{ if (!self.told) self.told = [NSMutableDictionary new];
      for (NSDictionary *a in o[@"alerts"]) { if (![a[@"id"] isKindOfClass:NSString.class] || ![a[@"title"] isKindOfClass:NSString.class]) continue; NSDate *was = self.told[a[@"id"]]; if (self.seeded && (!was || -was.timeIntervalSinceNow > 600)) [self tell:a]; self.told[a[@"id"]] = NSDate.date; } self.seeded = YES; }); }] resume];
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)c willPresentNotification:(UNNotification *)n withCompletionHandler:(void (^)(UNNotificationPresentationOptions))ok { dispatch_async(dispatch_get_main_queue(), ^{ ok(self.win.isKeyWindow ? 0 : UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList); }); }
- (void)userNotificationCenter:(UNUserNotificationCenter *)c didReceiveNotificationResponse:(UNNotificationResponse *)n withCompletionHandler:(void (^)(void))ok { dispatch_async(dispatch_get_main_queue(), ^{ [self.win makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES]; ok(); }); }
- (void)check { // every 3 s: does the monitor answer?
  if (self.asking) return; self.asking = YES; self.ticks++; NSURLRequest *r = [NSURLRequest requestWithURL:[NSURL URLWithString:[self.page stringByAppendingString:@"/live.js"]] cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:3];
  [[NSURLSession.sharedSession dataTaskWithRequest:r completionHandler:^(NSData *d, NSURLResponse *res, NSError *err) { dispatch_async(dispatch_get_main_queue(), ^{ self.asking = NO;
    if (!err && ((NSHTTPURLResponse *)res).statusCode == 200) { self.misses = 0; [self alerts]; if (!self.loaded) { self.loaded = YES; [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:self.page]]]; } return; }
    if (self.stopped) return; self.misses++; // the guard brings it back by itself in a moment; after two misses the window makes sure there is a guard
    if (self.ticks == 1 || self.misses == 2) [self watch]; else if (self.misses % 10 == 0) { [self watch]; self.loaded = NO; [self say:@"Програмата още не отговаря.<br>Ако macOS пита за достъп до диска или до мрежата, натисни „Разреши“."]; } }); }] resume];
}
- (void)webView:(WKWebView *)w decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))ok { NSURL *u = a.request.URL; if ([u.scheme isEqual:@"about"] || [u.host isEqual:@"localhost"]) return ok(WKNavigationActionPolicyAllow); [NSWorkspace.sharedWorkspace openURL:u]; ok(WKNavigationActionPolicyCancel); }
- (void)webView:(WKWebView *)w didFinishNavigation:(WKNavigation *)n { if (!self.shot || !self.loaded) return; dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [w takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *i, NSError *e) { if (i) [[[NSBitmapImageRep imageRepWithData:i.TIFFRepresentation] representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:self.shot atomically:YES]; }]; }); }
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w { self.loaded = NO; }
- (void)reload:(id)s { self.loaded = NO; [self check]; }
- (void)bigger:(id)s { self.web.pageZoom = MIN(2.5, self.web.pageZoom + .1); } - (void)smaller:(id)s { self.web.pageZoom = MAX(.6, self.web.pageZoom - .1); } - (void)normal:(id)s { self.web.pageZoom = 1; }
- (void)menus {
  NSMenu *bar = [NSMenu new]; NSApp.mainMenu = bar; NSMenu *(^add)(NSString *) = ^(NSString *t) { NSMenuItem *i = [bar addItemWithTitle:t action:nil keyEquivalent:@""]; NSMenu *m = [[NSMenu alloc] initWithTitle:t]; i.submenu = m; return m; };
  NSMenu *a = add(@"Светлина - Аудио"); [a addItemWithTitle:@"Скрий" action:@selector(hide:) keyEquivalent:@"h"]; [a addItem:NSMenuItem.separatorItem]; [a addItemWithTitle:@"Тихи известия" action:@selector(toggleNotes:) keyEquivalent:@""]; [a addItemWithTitle:@"Спри наблюдението…" action:@selector(stopWatch:) keyEquivalent:@""]; [a addItem:NSMenuItem.separatorItem]; [a addItemWithTitle:@"Затвори (наблюдението продължава)" action:@selector(terminate:) keyEquivalent:@"q"];
  NSMenu *e = add(@"Редактиране"); [e addItemWithTitle:@"Изрежи" action:@selector(cut:) keyEquivalent:@"x"]; [e addItemWithTitle:@"Копирай" action:@selector(copy:) keyEquivalent:@"c"]; [e addItemWithTitle:@"Постави" action:@selector(paste:) keyEquivalent:@"v"]; [e addItemWithTitle:@"Избери всичко" action:@selector(selectAll:) keyEquivalent:@"a"];
  NSMenu *v = add(@"Изглед"); [v addItemWithTitle:@"Презареди" action:@selector(reload:) keyEquivalent:@"r"]; [v addItemWithTitle:@"По-едро" action:@selector(bigger:) keyEquivalent:@"+"]; [v addItemWithTitle:@"По-дребно" action:@selector(smaller:) keyEquivalent:@"-"]; [v addItemWithTitle:@"Нормално" action:@selector(normal:) keyEquivalent:@"0"]; NSMenuItem *f = [v addItemWithTitle:@"Цял екран" action:@selector(toggleFullScreen:) keyEquivalent:@"f"]; f.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
  NSMenu *w = add(@"Прозорец"); [w addItemWithTitle:@"Затвори" action:@selector(performClose:) keyEquivalent:@"w"]; [w addItemWithTitle:@"Смали" action:@selector(performMiniaturize:) keyEquivalent:@"m"]; NSApp.windowsMenu = w;
}
- (void)applicationDidFinishLaunching:(NSNotification *)n {
  self.page = [NSString stringWithFormat:@"http://localhost:%@", cfg(@"SVPort")]; self.shot = NSProcessInfo.processInfo.environment[@"SVETLINA_TEST"]; [self menus];
  self.win = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1400, 900) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
  self.win.title = @"Светлина - Аудио"; self.win.releasedWhenClosed = NO; self.win.minSize = NSMakeSize(360, 480); self.win.backgroundColor = [NSColor colorWithSRGBRed:27/255. green:30/255. blue:32/255. alpha:1]; self.win.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]; self.win.titlebarAppearsTransparent = YES;
  self.web = [[WKWebView alloc] initWithFrame:self.win.contentView.bounds]; self.web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable; self.web.navigationDelegate = self; self.web.underPageBackgroundColor = self.win.backgroundColor; [self.win.contentView addSubview:self.web];
  [self say:@"Пускам…"]; if (!self.shot) { [self.win center]; self.win.frameAutosaveName = @"main"; [self.win makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES]; }
  signal(SIGTERM, SIG_IGN); dispatch_source_t q = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, SIGTERM, 0, dispatch_get_main_queue()); dispatch_source_set_event_handler(q, ^{ [NSApp terminate:nil]; }); dispatch_resume(q); self.term = q; // a polite stop from outside is the same as Quit
  [self ask]; [self check]; [NSTimer scheduledTimerWithTimeInterval:3 repeats:YES block:^(NSTimer *t) { [self check]; }];
}
- (BOOL)applicationShouldHandleReopen:(NSApplication *)a hasVisibleWindows:(BOOL)v { if (!self.shot) [self.win makeKeyAndOrderFront:nil]; return YES; } // the window may be closed; watching goes on
@end
int main(int c, char **v) { @autoreleasepool { if (c > 1 && !strcmp(v[1], "--guard")) return guard(); NSApplication *a = NSApplication.sharedApplication; App *d = [App new]; a.delegate = d; a.activationPolicy = NSApplicationActivationPolicyRegular; [a run]; } return 0; }
