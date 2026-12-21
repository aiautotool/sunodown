import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Player is a sibling of the scroller, never a ListView item. Scroll does not
/// unmount the iframe or lose its playback position/gesture state.
class LearningLayout extends StatelessWidget {
  final Widget Function(double aspectRatio) player;
  final Widget controls;
  final List<Widget> children;
  const LearningLayout({super.key,required this.player,required this.controls,required this.children});
  @override Widget build(BuildContext context)=>SafeArea(child:LayoutBuilder(builder:(context,c){
    final horizontal=c.maxWidth>=820||(c.maxWidth>=610&&c.maxHeight<500);
    final width=horizontal?math.min(560.0,c.maxWidth*.46):math.min(620.0,c.maxWidth);
    final available=horizontal?c.maxHeight-55:c.maxHeight*.45;
    final height=math.max(200.0,math.min(width*9/16,available));
    final pane= SizedBox(
      width:horizontal?width:c.maxWidth,
      child:Column(mainAxisSize:MainAxisSize.min,children:[
        Center(child:SizedBox(key:const ValueKey('fixed-video-surface'),width:width,height:height,child:player(width/height))),
        SizedBox(width:width,child:controls)
      ]),
    );
    final content=Expanded(child:Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:800),child:ListView(
      key:const ValueKey('learning-scroll'),padding:const EdgeInsets.fromLTRB(14,12,14,24),children:children,
    ))));
    return Flex(direction:horizontal?Axis.horizontal:Axis.vertical,crossAxisAlignment:horizontal?CrossAxisAlignment.start:CrossAxisAlignment.center,children:[
      pane,if(horizontal)const VerticalDivider(width:1)else const Divider(height:1),content,
    ]);
  }));
}
