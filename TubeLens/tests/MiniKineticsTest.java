package kr.tubelens.player;

/** Standalone JVM regression checks. Run without an Android SDK or UI. */
public final class MiniKineticsTest {
    private static int total;
    private static void check(boolean pass){
        if(!pass)throw new AssertionError("Check "+(total+1));
        total++;
    }
    private static void near(float actual,float expected){check(Math.abs(actual-expected)<.003f);}
    private static void path(float density,float x,float y,float targetX,float top,float scale){
        x*=density;y*=density;targetX*=density;top*=density;
        float distance=MiniKinetics.travel(y,top,scale,density);
        float previous=1;
        for(int i=0;i<=60;i++){
            float dy=i*distance/60;
            float t=MiniKinetics.progress(dy,distance);
            float s=1+(scale-1)*t;
            near(y*s+top*t,y+dy);
            check(s<=previous&&s>0);
            previous=s;
            float tx=MiniKinetics.horizontal(t,targetX,x,scale);
            check(tx>=-.01f&&tx<=Math.max(targetX,x*(1-scale))+.01f);
            if(i==0)near(tx,0);
            if(i==60){near(tx,targetX);near(s,scale);}
        }
        near(MiniKinetics.progress(-8,distance),0);
        near(MiniKinetics.progress(distance*2,distance),1);
        near(MiniKinetics.progress(distance*.27f,distance),.27f);
    }
    public static void main(String[] args){
        for(float d:new float[]{1,1.5f,2,3.5f,4}){
            for(float hz:new float[]{60f,90f,120f}){
                float dt=1000f/hz;
                float shown=0;
                for(int i=1;i<=60;i++){
                    float target=i*.4f*d;
                    float next=MiniKinetics.follow(shown,target,dt,0,d);
                    check(next>shown&&next<=target&&target-next<=d+.001f);
                    shown=next;
                }
                float jump=MiniKinetics.follow(shown,320*d,dt,0,d);
                check(jump>=319*d&&jump<=320*d);
                float reverse=MiniKinetics.follow(jump,240*d,dt,0,d);
                check(reverse<=241*d&&reverse>=240*d);
                near(MiniKinetics.follow(reverse,240*d,dt,24,d),240*d);
            }
            for(float[] r:new float[][]{{412,835,412,232},{1333,776,880,495},{835,412,835,222},{800,1280,800,450}}){
                for(float aspect:new float[]{16f/9f,9f/16f,1f}){
                    float ratio=MiniKinetics.screenRatio(r[0]*d,r[1]*d,r[2]*d,r[3]*d,aspect);
                    check(ratio>1&&ratio<4);
                    float travel=MiniKinetics.screenTravel(r[3]*d,d);
                    check(!MiniKinetics.switchScreen(25*d,22*d,travel,d));
                    check(MiniKinetics.switchScreen(90*d,0,travel,d));
                    check(MiniKinetics.switchScreen(22*d,710*d,travel,d));
                    check(!MiniKinetics.switchScreen(95*d,-800*d,travel,d));
                    float last=0;
                    for(int n=0;n<=100;n++){
                        float f=MiniKinetics.progress(n*travel/100,travel);
                        float grow=1+(ratio-1)*f,shrink=1+(1/ratio-1)*f;
                        check(grow>last&&shrink>0);
                        near(grow,ratio*(1+(1/ratio-1)*(1-f)));
                        last=grow;
                    }
                }
            }
            path(d,205,105,9,680,94f/412f);
            path(d,350,192,9,692,94f/412f);
            path(d,400,220,504,1030,282f/800f);
            path(d,210,315,921,396,398f/880f);
            check(!MiniKinetics.shouldDock(13*d,1300*d,600*d,d));
            check(!MiniKinetics.shouldDock(24*d,25*d,600*d,d));
            check(MiniKinetics.shouldDock(18*d,780*d,600*d,d));
            check(MiniKinetics.shouldDock(116*d,0,600*d,d));
            check(!MiniKinetics.shouldDock(186*d,-830*d,600*d,d));
            for(int sign:new int[]{-1,1}){
                check(MiniKinetics.dismissDirection(sign*19*d,sign*1150*d,30*d,360*d,d)==sign);
                check(MiniKinetics.dismissDirection(sign*138*d,0,0,360*d,d)==sign);
                check(MiniKinetics.dismissDirection(sign*32*d,sign*126*d,0,360*d,d)==0);
                check(MiniKinetics.dismissDirection(sign*8*d,sign*1320*d,0,360*d,d)==0);
                check(MiniKinetics.dismissDirection(sign*148*d,-sign*980*d,0,360*d,d)==0);
                check(MiniKinetics.dismissDirection(sign*25*d,sign*880*d,1000*d,360*d,d)==0);
                float end=MiniKinetics.offscreen(sign,1333*d,921*d,1319*d,d);
                check(sign<0?end+1319*d<0:end+921*d>1333*d);
                float exit=MiniKinetics.offscreen(sign,412*d,0,412*d,d);
                check(sign<0?exit+412*d<0:exit>412*d);
                check(MiniKinetics.flightMillis(sign*360*d,sign*5100*d,d)<MiniKinetics.flightMillis(sign*360*d,0,d));
            }
            check(MiniKinetics.settleMillis(.91f,630*d,3900*d,d)<MiniKinetics.settleMillis(.91f,630*d,0,d));
        }
        System.out.println("MiniKinetics: "+total+" checks passed");
    }
}
