// Provider pages have no native message handler. The reader runs in an isolated
// WebKit world only for HTTPS usage pages. Its return value must be numeric CSV.
@interface UsageWindow : NSObject {
    NSString *provider,*key,*program;
    NSWindow *panel;
    WKWebView *view;
    BOOL active,reading,connected;
    int nextCheck;
    NSUInteger generation;
}
- (id)initFor:(NSString *)name;
- (void)show;
- (BOOL)visible;
- (void)resume;
- (void)stop;
@end

@implementation UsageWindow
- (id)initFor:(NSString *)name {
    self=[super init];
    if(!self)return nil;
    provider=[name copy];
    key=[[NSString stringWithFormat:@"usage-%@",provider] copy];
    NSString *path=[[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"public/usage-page.js"];
    NSString *code=[NSString stringWithContentsOfFile:path encoding:4 error:NULL];
    program=[[NSString stringWithFormat:@"(()=>{ %@\n return visibleUsage('%@') })()",code,provider] copy];
    NSRect bounds=NSMakeRect(0,0,900,620);
    panel=[[NSWindow alloc] initWithContentRect:bounds styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
    [panel setReleasedWhenClosed:NO];
    [panel center];
    view=[[WKWebView alloc] initWithFrame:bounds configuration:[WKWebViewConfiguration new]];
    [panel setContentView:view];
    [NSTimer scheduledTimerWithTimeInterval:2.0 target:self selector:@selector(check:) userInfo:nil repeats:YES];
    return self;
}
- (BOOL)allowed:(NSURL *)url {
    if(![[url scheme] isEqualToString:@"https"] || [url port] || [url user] || [url password])return NO;
    NSString *host=[url host];
    if([provider isEqualToString:@"codex"])return [host isEqualToString:@"chatgpt.com"];
    if([provider isEqualToString:@"claude"])return [host isEqualToString:@"claude.ai"];
    return [host isEqualToString:@"opencode.ai"] || [host isEqualToString:@"console.opencode.ai"];
}
- (void)start:(BOOL)visible {
    if(active && !visible)return;
    NSString *saved=[[NSUserDefaults standardUserDefaults] stringForKey:key];
    NSURL *url=saved?[NSURL URLWithString:saved]:nil;
    if(![self allowed:url]){
        if(!visible)return;
        url=[NSURL URLWithString:[provider isEqualToString:@"claude"]?@"https://claude.ai/settings/usage":([provider isEqualToString:@"codex"]?@"https://chatgpt.com/codex/settings/usage":@"https://opencode.ai/console")];
    }
    generation++;
    active=YES;
    connected=!visible;
    nextCheck=0;
    if(visible){
        [window setLevel:NSNormalWindowLevel];
        [panel setTitle:@"Sign in and open your usage page"];
        [panel makeKeyAndOrderFront:nil];
    }
    [view loadRequest:[NSURLRequest requestWithURL:url]];
}
- (BOOL)visible { return [panel isVisible]; }
- (void)show { [self start:YES]; }
- (void)resume { [self start:NO]; }
- (void)stop {
    generation++;
    active=NO;
    connected=NO;
    [[NSUserDefaults standardUserDefaults] removeObjectForKey:key];
    [panel orderOut:nil];
    [view stopLoading];
    [view loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"about:blank"]]];
}
- (void)check:(NSTimer *)timer {
    if(!active||reading)return;
    if(![panel isVisible] && !connected){active=NO;[browser evaluateJavaScript:@"window.dispatchEvent(new Event('provider-closed'))" completionHandler:nil];return;}
    if(nextCheck>0){
        if(--nextCheck==0 && [self allowed:[view URL]])[view reload];
        return;
    }
    NSURL *url=[view URL];
    NSString *tip=[provider isEqualToString:@"claude"]?@"Open Settings → Usage":([provider isEqualToString:@"codex"]?@"Open Codex usage":@"Open Go subscription");
    if([url host])[panel setTitle:[NSString stringWithFormat:@"%@    ·    %@",[url host],tip]];
    if([view isLoading] || ![self allowed:url])return;
    NSUInteger token=generation;
    reading=YES;
    [view evaluateJavaScript:program inFrame:nil inContentWorld:[WKContentWorld defaultClientWorld] completionHandler:^(id result,NSError *error){
        reading=NO;
        if(!active||generation!=token||error||![result isKindOfClass:[NSString class]]||![result length]||[result length]>60)return;
        const char *digits=[result UTF8String];
        for(const char *c=digits;*c;c++)if((*c<'0'||*c>'9')&&*c!=','&&*c!='-')return;
        if(![self allowed:url]||![[url absoluteString] isEqualToString:[[view URL] absoluteString]])return;
        // Only keep the usage page's origin and path. Discard query parameters and fragments.
        NSString *link=[NSString stringWithFormat:@"https://%@%@",[url host],[url path]];
        [[NSUserDefaults standardUserDefaults] setObject:link forKey:key];
        NSString *notify=[NSString stringWithFormat:@"window.dispatchEvent(new CustomEvent('usage-reading',{detail:{id:'%@',csv:'%@'}}))",provider,result];
        [browser evaluateJavaScript:notify completionHandler:nil];
        connected=YES;
        nextCheck=150;
        if([panel isVisible]){
            [panel orderOut:nil];
            [browser evaluateJavaScript:@"window.dispatchEvent(new Event('provider-closed'))" completionHandler:nil];
            [window makeKeyAndOrderFront:nil];
        }
    }];
}
@end
