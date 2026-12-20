#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <stdlib.h>
#include <unistd.h>

static NSApplication *app;
static NSWindow *window;
static WKWebView *browser;
static NSTask *collector;
#import "UsageWindow.h"
static UsageWindow *claudePage, *goPage, *codexPage;

static NSInteger alert(NSString *title, NSString *message, NSString *action, NSString *cancel) {
    NSAlert *a = [NSAlert new];
    [a setMessageText:title];
    [a setInformativeText:message];
    [a addButtonWithTitle:action];
    if (cancel) [a addButtonWithTitle:cancel];
    NSInteger result = [a runModal];
    [a release];
    return result;
}

// Install into the current user's Applications folder without elevated privileges.
static BOOL installIfNeeded(void) {
    NSFileManager *files = [NSFileManager defaultManager];
    NSString *here = [[NSBundle mainBundle] bundlePath];
    NSString *apps = [NSHomeDirectory() stringByAppendingPathComponent:@"Applications"];
    NSString *target = [apps stringByAppendingPathComponent:@"LimitDeck.app"];
    if ([here hasPrefix:@"/Applications/"] || [here isEqualToString:target]) return NO;
    if ([files fileExistsAtPath:target]) {
        if(![[[NSBundle bundleWithPath:target] bundleIdentifier] isEqualToString:@"app.limitdeck.widget"])return NO;
        if (alert(@"Update LimitDeck?", @"Replace the installed app with this version. Your settings stay on this Mac.", @"Update", @"Run here") != NSAlertFirstButtonReturn) return NO;
        NSError *error=nil;
        NSString *temp=[apps stringByAppendingPathComponent:[NSString stringWithFormat:@".LimitDeck-%d.app",(int)getpid()]];
        if (![files copyItemAtPath:here toPath:temp error:&error] ||
            ![files replaceItemAtURL:[NSURL fileURLWithPath:target] withItemAtURL:[NSURL fileURLWithPath:temp] backupItemName:nil options:1 resultingItemURL:NULL error:&error]) {
            alert(@"Couldn’t update LimitDeck", [error localizedDescription], @"Run here",nil);
            return NO;
        }
    } else {
        if (alert(@"Install LimitDeck?", @"Add LimitDeck to your Applications folder and open the cat widget. No administrator password is needed.", @"Install", @"Run here") != NSAlertFirstButtonReturn) return NO;
        NSError *error = nil;
        if (![files createDirectoryAtPath:apps withIntermediateDirectories:YES attributes:nil error:&error] ||
            ![files copyItemAtPath:here toPath:target error:&error]) {
            alert(@"Couldn’t install LimitDeck", [error localizedDescription], @"Run here", nil);
            return NO;
        }
    }
    NSTask *open = [NSTask launchedTaskWithLaunchPath:@"/usr/bin/open" arguments:@[@"-n", target]];
    [open waitUntilExit];
    return [open terminationStatus] == 0;
}

static BOOL startHost(void) {
    NSString *base = [[NSBundle mainBundle] resourcePath];
    NSString *bin = [[[base stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"Helpers"] stringByAppendingPathComponent:@"node"];
    NSString *home = NSHomeDirectory();
    NSString *path = [NSString stringWithFormat:@"/opt/homebrew/bin:/usr/local/bin:%@/.local/bin:%@/.opencode/bin:%@/.bun/bin:/usr/bin:/bin:/usr/sbin:/sbin",home,home,home];
    path=[NSString stringWithFormat:@"%@:%@/.volta/bin:%@/Library/pnpm:%@/.npm-global/bin:%@/.local/share/mise/shims:%@",path,home,home,home,home,[bin stringByDeletingLastPathComponent]];
    setenv("PATH",[path UTF8String],1);
    unsetenv("NODE_OPTIONS");
    unsetenv("NODE_PATH");
    collector=[NSTask new];
    [collector setLaunchPath:bin];
    [collector setCurrentDirectoryPath:base];
    [collector setArguments:@[@"server.mjs", @"--desktop"]];
    NSPipe *pipe=[NSPipe pipe];
    [collector setStandardOutput:pipe];
    NSError *error=nil;
    if (![collector launchAndReturnError:&error]) {
        alert(@"Couldn’t start LimitDeck", [error localizedDescription], @"Close", nil);
        return NO;
    }
    NSData *ready=[[pipe fileHandleForReading] availableData];
    if (![ready length]) {
        alert(@"LimitDeck couldn’t start", @"Close any earlier copy of LimitDeck using port 4731 and try again.", @"Close", nil);
        return NO;
    }
    return YES;
}

@interface Deck : NSObject <NSApplicationDelegate, WKScriptMessageHandler>
@end
@implementation Deck
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }
- (void)applicationWillTerminate:(NSNotification *)note {
    if ([collector isRunning]) [collector terminate];
}
- (void)phone:(id)sender {
    [window makeKeyAndOrderFront:nil];
    [browser evaluateJavaScript:@"window.dispatchEvent(new Event('show-phone'))" completionHandler:nil];
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    id body=[message body];
    if (![body isKindOfClass:[NSDictionary class]]) return;
    NSString *provider=[body objectForKey:@"provider"];
    if([provider isKindOfClass:[NSString class]] && ([provider isEqualToString:@"codex"] || [provider isEqualToString:@"go"] || [provider isEqualToString:@"claude"])) {
        UsageWindow **page=[provider isEqualToString:@"go"]?&goPage:([provider isEqualToString:@"codex"]?&codexPage:&claudePage);
        if(!*page)*page=[[UsageWindow alloc] initFor:provider];
        NSString *action=[body objectForKey:@"action"];
        if([action isEqualToString:@"stop"])[*page stop];
        if([action isEqualToString:@"connect"])[*page show];
        if([action isEqualToString:@"resume"])[*page resume];
        return;
    }
    NSString *url=[body objectForKey:@"url"];
    if ([url isKindOfClass:[NSString class]] && [url hasPrefix:@"https://"]) {
        [[NSWorkspace sharedWorkspace] openURL:[NSURL URLWithString:url]];
        return;
    }
    BOOL compact=[[body objectForKey:@"compact"] boolValue];
    CGFloat height=[[body objectForKey:@"height"] doubleValue];
    if (!(height>0 && height<10000)) return;
    NSRect visible = [[window screen] visibleFrame];
    if(visible.size.height<100) visible=[[NSScreen mainScreen] visibleFrame];
    NSRect old = [window frame];
    NSRect content = NSMakeRect(0,0,compact?500:770,MAX(200,height));
    NSRect frame=[window frameRectForContentRect:content];
    frame.size.width=MIN(frame.size.width,visible.size.width);
    frame.size.height=MIN(frame.size.height,visible.size.height);
    frame.origin.x=MAX(visible.origin.x,MIN(old.origin.x,NSMaxX(visible)-frame.size.width));
    frame.origin.y=MAX(visible.origin.y,MIN(NSMaxY(old),NSMaxY(visible))-frame.size.height);
    [window setLevel:(compact && ![claudePage visible] && ![goPage visible] && ![codexPage visible])?NSFloatingWindowLevel:NSNormalWindowLevel];
    if (!NSEqualRects(frame,old)) [window setFrame:frame display:YES];
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [app activateIgnoringOtherApps:YES];
    if (installIfNeeded() || !startHost()) { [app terminate:nil]; return; }
    NSMenu *main=[NSMenu new];
    NSMenuItem *root=[NSMenuItem new];
    [main addItem:root];
    NSMenu *actions=[[NSMenu alloc] initWithTitle:@"LimitDeck"];
    [[actions addItemWithTitle:@"iPhone widget…" action:@selector(phone:) keyEquivalent:@"i"] setTarget:self];
    [actions addItem:[NSMenuItem separatorItem]];
    [actions addItemWithTitle:@"Hide LimitDeck" action:@selector(hide:) keyEquivalent:@"h"];
    [actions addItemWithTitle:@"Quit LimitDeck" action:@selector(terminate:) keyEquivalent:@"q"];
    [root setSubmenu:actions];
    NSMenuItem *editRoot=[NSMenuItem new];
    [main addItem:editRoot];
    NSMenu *edit=[[NSMenu alloc] initWithTitle:@"Edit"];
    [edit addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    [editRoot setSubmenu:edit];
    [app setMainMenu:main];
    NSRect area=NSMakeRect(0,0,500,260);
    window=[[NSWindow alloc] initWithContentRect:area styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
    [window setReleasedWhenClosed:NO];
    [window setTitle:@"LimitDeck"];
    [window setBackgroundColor:[NSColor blackColor]];
    [window setAppearance:[NSAppearance appearanceNamed:@"NSAppearanceNameDarkAqua"]];
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    [[config userContentController] addScriptMessageHandler:self name:@"deck"];
    browser=[[WKWebView alloc] initWithFrame:area configuration:config];
    [window setContentView:browser];
    [window center];
    [window makeKeyAndOrderFront:nil];
    [browser loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"http://127.0.0.1:4731/"]]];
}
@end
int main(void) {
    @autoreleasepool {
        app=[NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Deck *delegate=[Deck new];
        [app setDelegate:delegate];
        [app run];
    }
    return 0;
}
