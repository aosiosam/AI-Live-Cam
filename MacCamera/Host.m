#import <Foundation/Foundation.h>
#import <SystemExtensions/SystemExtensions.h>
#import <CoreMediaIO/CMIOHardware.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#include <unistd.h>

@interface Activation : NSObject <OSSystemExtensionRequestDelegate>
@end
@implementation Activation
- (void)requestNeedsUserApproval:(OSSystemExtensionRequest *)request {
    fprintf(stderr, "approval\n");
}
- (OSSystemExtensionReplacementAction)request:(OSSystemExtensionRequest *)request
    actionForReplacingExtension:(OSSystemExtensionProperties *)existing
    withExtension:(OSSystemExtensionProperties *)replacement {
    return OSSystemExtensionReplacementActionReplace;
}
- (void)request:(OSSystemExtensionRequest *)request didFinishWithResult:(OSSystemExtensionRequestResult)result {
    exit(result == OSSystemExtensionRequestCompleted ? 0 : 2);
}
- (void)request:(OSSystemExtensionRequest *)request didFailWithError:(NSError *)error {
    fprintf(stderr,"%s\n", error.localizedDescription.UTF8String);
    exit(1);
}
@end

static NSData *property(CMIOObjectID obj, CMIOObjectPropertySelector selector, CMIOObjectPropertyScope scope) {
    CMIOObjectPropertyAddress addr = {selector,scope,0};
    UInt32 n = 0;
    if (CMIOObjectGetPropertyDataSize(obj,&addr,0,NULL,&n) || !n) return nil;
    NSMutableData *data = [NSMutableData dataWithLength:n];
    if (CMIOObjectGetPropertyData(obj,&addr,0,NULL,n,&n,data.mutableBytes)) return nil;
    data.length = n;
    return data;
}

static BOOL findCamera(CMIODeviceID *device, CMIOStreamID *stream) {
    NSData *list = property(kCMIOObjectSystemObject,kCMIOHardwarePropertyDevices,kCMIOObjectPropertyScopeGlobal);
    const CMIODeviceID *ids = list.bytes;
    for (NSUInteger i=0; i<list.length/sizeof(*ids); ++i) {
        NSData *uid = property(ids[i],kCMIODevicePropertyDeviceUID,kCMIOObjectPropertyScopeGlobal);
        if (uid.length != sizeof(CFStringRef)) continue;
        NSString *name = CFBridgingRelease(*(CFStringRef const *)uid.bytes);
        if (![name isEqualToString:@"com.ai-live-cam.virtual"] &&
            ![name.uppercaseString isEqualToString:@"2576EA79-4D8A-4882-BD32-6CE4955BF85C"]) continue;
        NSData *ports = property(ids[i],kCMIODevicePropertyStreams,kCMIODevicePropertyScopeOutput);
        if (ports.length < sizeof(*stream)) continue;
        *device = ids[i];
        [ports getBytes:stream length:sizeof(*stream)];
        return YES;
    }
    return NO;
}

static void changed(CMIOStreamID stream, void *token, void *ref) {}
static int publish(CMIODeviceID device, CMIOStreamID stream) {
    CMSimpleQueueRef q = NULL;
    if (CMIOStreamCopyBufferQueue(stream, changed, NULL, &q) || !q) return 4;
    if (CMIODeviceStartStream(device,stream)) { CFRelease(q); return 5; }
    static uint8_t bytes[640*480*4];
    NSDictionary *attrs = @{(id)kCVPixelBufferIOSurfacePropertiesKey:@{}};
    while (fread(bytes,1,sizeof(bytes),stdin)==sizeof(bytes)) {
        @autoreleasepool {
            if (CMSimpleQueueGetCount(q) >= CMSimpleQueueGetCapacity(q)) continue;
            CVPixelBufferRef pixel = NULL;
            if (CVPixelBufferCreate(NULL,640,480,kCVPixelFormatType_32BGRA,(__bridge CFDictionaryRef)attrs,&pixel)) continue;
            if (CVPixelBufferLockBaseAddress(pixel,0)) { CFRelease(pixel); continue; }
            uint8_t *base = CVPixelBufferGetBaseAddress(pixel);
            for (int y=0; y<480; y++) memcpy(base+y*CVPixelBufferGetBytesPerRow(pixel),bytes+y*2560,2560);
            CVPixelBufferUnlockBaseAddress(pixel,0);
            CMVideoFormatDescriptionRef format = NULL;
            CMSampleTimingInfo timing = {CMTimeMake(1,24),CMClockGetTime(CMClockGetHostTimeClock()),kCMTimeInvalid};
            CMSampleBufferRef frame = NULL;
            if (!CMVideoFormatDescriptionCreateForImageBuffer(NULL,pixel,&format)) {
                if (!CMSampleBufferCreateReadyWithImageBuffer(NULL,pixel,format,&timing,&frame)) {
                    if (CMSimpleQueueEnqueue(q,frame)) CFRelease(frame);
                }
                CFRelease(format);
            }
            CFRelease(pixel);
        }
    }
    CMIODeviceStopStream(device,stream);
    CFRelease(q);
    return 0;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc==2 && !strcmp(argv[1],"--install-camera")) {
            static Activation *delegate;
            delegate = [Activation new];
            OSSystemExtensionRequest *request = [OSSystemExtensionRequest activationRequestForExtension:
                @"com.ai-live-cam.studio.camera" queue:dispatch_get_main_queue()];
            request.delegate = delegate;
            [OSSystemExtensionManager.sharedManager submitRequest:request];
            dispatch_main();
        }
        if (argc==2 && (!strcmp(argv[1],"--detect-camera") || !strcmp(argv[1],"--send-camera"))) {
            CMIODeviceID device;
            CMIOStreamID stream;
            if (!findCamera(&device,&stream)) return 3;
            return !strcmp(argv[1],"--detect-camera") ? 0 : publish(device,stream);
        }
        NSString *runtime = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"Contents/MacOS/Electron"];
        argv[0] = (char *)runtime.fileSystemRepresentation;
        execv(argv[0],argv);
        return 1;
    }
}


