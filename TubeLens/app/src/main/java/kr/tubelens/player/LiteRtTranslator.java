package kr.tubelens.player;

import com.google.ai.edge.litertlm.*;
import java.util.List;
import java.util.Map;

/** CPU inference for the user-selected, verified model. */
public final class LiteRtTranslator implements LocalTranslator.Runtime {
    private final Engine engine;

    public LiteRtTranslator(String path,String cache,int context){
        engine=new Engine(new EngineConfig(path,new Backend.CPU(3,null),null,null,context,null,cache));
        try{engine.initialize();}
        catch(RuntimeException|LinkageError failure){
            try{engine.close();}catch(Exception ignored){}
            throw failure;
        }
    }

    static String escapeControlTokens(String value){return value.replace("<|","< |");}
    static int outputTokens(String text){return Math.min(384,Math.max(48,text.length()*2+12));}

    @Override public String translate(String instruction,String text){
        // Do not let a previous chat message influence this viewer's translation.
        var config=new ConversationConfig(null,List.of(),List.of(),
            new SamplerConfig(1,1.0,0.0,42),false,null,Map.of("enable_thinking",false),
            null,false,outputTokens(text));
        try(Conversation conversation=engine.createConversation(config)){
            Message reply=conversation.sendMessage(escapeControlTokens(instruction)+"\n\n"+escapeControlTokens(text));
            StringBuilder out=new StringBuilder();
            for(Content part:reply.getContents().getContents())
                if(part instanceof Content.Text t)out.append(t.getText());
            String value=out.toString().trim();
            int end=value.lastIndexOf("</think>");
            if(end>=0)value=value.substring(end+8).trim();
            return value.contains("<think>")?"":value;
        }
    }
    @Override public void close(){engine.close();}
}
