// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

final class ReleaseVersion {
    static boolean newer(String tag,String installed){
        if(!tag.matches("android-v[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}"))return false;
        String[] a=tag.substring("android-v".length()).split("\\.");
        String[] b=installed.split("[-.]");
        for(int i=0;i<3;i++){
            int diff=Integer.parseInt(a[i])-Integer.parseInt(b[i]);
            if(diff!=0)return diff>0;
        }
        return b.length>3;
    }
}
