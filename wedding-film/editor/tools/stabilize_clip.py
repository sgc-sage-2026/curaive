"""세로 손촬영 영상에서 4초를 잘라 먼 배경 기준으로 떨림을 없애고 1920x1080 24fps로 저장.
실행: python3 stabilize_clip.py 원본.mp4 시작초 화면중심y(1080x1920 기준) 출력.mp4   (필요: opencv-python-headless numpy ffmpeg)"""
import cv2,numpy as np,subprocess,sys
V,t0,cy=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]); N=92; out=sys.argv[4]
p=subprocess.run(['ffmpeg','-v','error','-ss',str(t0),'-t','4','-i',V,'-vf','fps=24','-frames:v',str(N),'-pix_fmt','bgr24','-f','rawvideo','-'],capture_output=True).stdout
F=np.frombuffer(p,np.uint8).reshape(-1,1920,1080,3); N=len(F)
def rel(a,b):
    a=cv2.cvtColor(a,6);b=cv2.cvtColor(b,6); m=np.zeros_like(a); m[60:800]=255
    p0=cv2.goodFeaturesToTrack(a,600,.008,10,mask=m); q,s,_=cv2.calcOpticalFlowPyrLK(a,b,p0,None,winSize=(41,41),maxLevel=5)
    r,s2,_=cv2.calcOpticalFlowPyrLK(b,a,q,None,winSize=(41,41),maxLevel=5); k=(s[:,0]==1)&(s2[:,0]==1)&(np.linalg.norm((r-p0)[:,0],axis=1)<1)
    M,_=cv2.estimateAffinePartial2D(p0[k],q[k],ransacReprojThreshold=1.5,maxIters=5000); return np.vstack([M,[0,0,1]])
C=np.array([540,cy,1.])
def par(M): c=M@C; return [c[0]-540,c[1]-cy,np.arctan2(M[1,0],M[0,0]),np.log(np.hypot(M[0,0],M[1,0]))]
def mat(p):
    s=np.exp(p[3]);c,n=s*np.cos(p[2]),s*np.sin(p[2]); R=np.array([[c,-n,0],[n,c,0],[0,0,1.]])
    T=np.eye(3);T[:2,2]=[540+p[0],cy+p[1]];U=np.eye(3);U[:2,2]=[-540,-cy]; return T@R@U
W=[np.eye(3)]*N
for it in range(3):
    G=[cv2.warpAffine(f,w[:2],(1080,1920),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE) if it else f for f,w in zip(F,W)]
    A=[np.eye(3)]
    for a,b in zip(G[:-1],G[1:]): A.append(rel(a,b)@A[-1])
    P=np.array([par(a) for a in A]); t=np.arange(N); L=np.stack([np.polyval(np.polyfit(t,P[:,j],1),t) for j in range(4)],1); L[:,2]=0 if it==0 else L[:,2]
    if it==0:
        k=np.polyfit(t,P[:,1],1)[0]*N/2; L[:,1]=P[:,1].mean()+np.linspace(-1,1,N)*np.clip(k,-20,20); L[:,2]=np.median(P[:,2]); L-=[*(P.mean(0)[:2]),0,0]; L[:,:2]+=P.mean(0)[:2]
    print(it,'residual px',np.round(np.sqrt(((P-L)[:,:2]**2).mean(0)),2))
    W=[mat(l)@np.linalg.inv(a)@w for l,a,w in zip(L,A,W)]
# find crop: valid x range inside window rows
def fits(cx,yc,w):
    h=w*9/16; q=np.array([[cx-w/2,yc-h/2,1],[cx+w/2,yc-h/2,1],[cx-w/2,yc+h/2,1],[cx+w/2,yc+h/2,1]]).T
    for M in W:
        s=np.linalg.inv(M)@q
        if s[0].min()<1 or s[0].max()>1078 or s[1].min()<1 or s[1].max()>1918: return False
    return True
best=max(((w,cx) for w in range(600,1081,6) for cx in range(300,800,6) if fits(cx,cy,w)),default=None); print('crop width',best)
w,cx=best; k=1920/w; Z=np.array([[k,0,960-cx*k],[0,k,540-cy*k],[0,0,1]])
ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1920x1080','-r','24','-i','-','-c:v','libx264','-crf','14','-preset','fast','-pix_fmt','yuv420p','-vf','scale=out_color_matrix=bt709','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',out],stdin=subprocess.PIPE)
for f,M in zip(F,W): ff.stdin.write(cv2.warpAffine(f,(Z@M)[:2],(1920,1080),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE).tobytes())
ff.stdin.close();ff.wait()
