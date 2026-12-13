'use client';
import { useRef } from 'react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import type { FixedAsset } from '../_lib/types';

export function QrDialog({ asset, open, onOpenChange }: { asset: FixedAsset | null; open: boolean; onOpenChange: (o: boolean) => void }) {
    // The original rendered <QRCode> but imported QRCodeCanvas, and downloaded document.querySelector('canvas') - i.e. the first canvas on the page.
    const holder = useRef<HTMLDivElement>(null);
    const download = () => {
        const canvas = holder.current?.querySelector('canvas');
        if (!canvas || !asset) return;
        const a = document.createElement('a');
        a.download = `qr_${asset.asset_code || asset.id}.png`;
        a.href = canvas.toDataURL();
        a.click();
    };
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader><DialogTitle>Asset QR code</DialogTitle><DialogDescription>Print and attach to the asset. Scanning opens its record, where it can be marked as physically verified.</DialogDescription></DialogHeader>
                {asset && (
                    <div className="flex flex-col items-center py-4 space-y-4">
                        <div ref={holder} className="bg-white p-4 rounded-lg">
                            <QRCodeCanvas value={`https://my.clearbook.africa/assets/${asset.id}`} size={200} level="H" includeMargin />
                        </div>
                        <div className="text-center">
                            <p className="font-bold">{asset.asset_name}</p>
                            <p className="text-sm text-muted-foreground font-mono">{asset.asset_code}</p>
                        </div>
                        <Button variant="outline" onClick={download}><Download className="mr-2 h-4 w-4" />Download QR code</Button>
                    </div>
                )}
                <DialogFooter><DialogClose asChild><Button>Close</Button></DialogClose></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
