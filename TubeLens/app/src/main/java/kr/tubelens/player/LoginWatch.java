package kr.tubelens.player;

/** UI-thread only. Track the document, never the account URL or its contents. */
final class LoginWatch {
    interface Ui {
        void clear();
        void schedule(int delayMs);
    }
    private final Ui ui;
    private boolean account, foreground, waiting, interrupted, unknownFailure;

    LoginWatch(Ui ui){this.ui=ui;}
    boolean active(){return account;}

    void start(boolean login){
        account=waiting=login;
        interrupted=false;
        unknownFailure=false;
        update();
    }
    void foreground(boolean value){
        if(foreground==value)return;
        foreground=value;
        update();
    }
    void painted(){
        if(!unknownFailure)dismissRetry();
    }
    void unknownFailure(){
        // Gecko can report an unknown error during the handoff from a challenge.
        // Give the same session time to finish, even if it painted earlier.
        if(!account||unknownFailure)return;
        unknownFailure=true;
        waiting=true;
        update();
    }
    void dismissRetry(){
        if(!waiting)return;
        waiting=false;
        update();
    }
    void stopped(boolean ok){
        // An interrupted navigation is common during redirects. A successful
        // stop can also precede first paint. Neither means sign-in is finished.
        if(!waiting||unknownFailure||interrupted==(!ok))return;
        interrupted=!ok;
        update();
    }
    boolean canOfferRetry(){return foreground&&waiting;}
    private void update(){
        ui.clear();
        if(canOfferRetry())ui.schedule(interrupted||unknownFailure?5000:15000);
    }
}
