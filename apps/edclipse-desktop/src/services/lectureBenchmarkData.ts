export const LECTURE_SEGMENTS = [
  {
    "id": "1",
    "startTime": 0,
    "endTime": 9,
    "startTimeStr": "00:00:00.000",
    "endTimeStr": "00:00:09.000",
    "text": "Now before we dive into the course content, I'd like to give you a teaser or a taste of what you'll be able to do by the end of the course."
  },
  {
    "id": "2",
    "startTime": 9,
    "endTime": 17,
    "startTimeStr": "00:00:09.000",
    "endTimeStr": "00:00:17.000",
    "text": "So this is going to be one example that's based on one topic that's covered in one subsection of the course."
  },
  {
    "id": "3",
    "startTime": 17,
    "endTime": 27.13,
    "startTimeStr": "00:00:17.000",
    "endTimeStr": "00:00:27.130",
    "text": "Now because this is a teaser lecture, I'm not going to explain the technical aspect of how am I doing this because I'm going to teach you how to do this as you go through the course."
  },
  {
    "id": "4",
    "startTime": 27.13,
    "endTime": 38.13,
    "startTimeStr": "00:00:27.130",
    "endTimeStr": "00:00:38.130",
    "text": "For now, just sit back and enjoy this lecture and after this lecture, we're going to dive into the course content where you learn how to do things like this and much much more."
  },
  {
    "id": "5",
    "startTime": 38.13,
    "endTime": 44.13,
    "startTimeStr": "00:00:38.130",
    "endTimeStr": "00:00:44.130",
    "text": "So in this example, we're going to be hacking this Windows 11 computer from this hacking machine."
  },
  {
    "id": "6",
    "startTime": 44.13,
    "endTime": 52.35,
    "startTimeStr": "00:00:44.130",
    "endTimeStr": "00:00:52.350",
    "text": "In the first section of the course, I'm going to show you how to set up your hacking lab, including this hacking machine and the target Windows machine."
  },
  {
    "id": "7",
    "startTime": 52.35,
    "endTime": 58.35,
    "startTimeStr": "00:00:52.350",
    "endTimeStr": "00:00:58.350",
    "text": "But for now, what I want to do is I want to hack this computer from this hacking machine."
  },
  {
    "id": "8",
    "startTime": 58.35,
    "endTime": 66.67,
    "startTimeStr": "00:00:58.350",
    "endTimeStr": "00:01:06.670",
    "text": "Now the attack that I'm going to show you right now and everything that I show you throughout the course works on Windows 11 and Windows 10 and previous versions."
  },
  {
    "id": "9",
    "startTime": 66.67,
    "endTime": 75.7,
    "startTimeStr": "00:01:06.670",
    "endTimeStr": "00:01:15.700",
    "text": "But for now, I'm using Windows 11 because it's the latest and the way that I'm going to hack that computer mainly, I'm going to be using a framework called beef."
  },
  {
    "id": "10",
    "startTime": 76.7,
    "endTime": 83.7,
    "startTimeStr": "00:01:16.700",
    "endTimeStr": "00:01:23.700",
    "text": "Beef is a browser exploitation framework that allows us to run a number of attacks against a target browser."
  },
  {
    "id": "11",
    "startTime": 83.7,
    "endTime": 90.7,
    "startTimeStr": "00:01:23.700",
    "endTimeStr": "00:01:30.700",
    "text": "Now for us to be able to use beef, we have to inject beef's code into the target browser."
  },
  {
    "id": "12",
    "startTime": 90.7,
    "endTime": 98.7,
    "startTimeStr": "00:01:30.700",
    "endTimeStr": "00:01:38.700",
    "text": "So we have to actually inject beef's code into the browser of the target computer, which happens to be Chrome in this example."
  },
  {
    "id": "13",
    "startTime": 98.7,
    "endTime": 107.7,
    "startTimeStr": "00:01:38.700",
    "endTimeStr": "00:01:47.700",
    "text": "We're going to use another program called better cap in order to inject beef's hook code automatically into the target browser."
  },
  {
    "id": "14",
    "startTime": 107.7,
    "endTime": 112.7,
    "startTimeStr": "00:01:47.700",
    "endTimeStr": "00:01:52.700",
    "text": "So the target user will not even know that they clicked or did something suspicious."
  },
  {
    "id": "15",
    "startTime": 112.7,
    "endTime": 115.7,
    "startTimeStr": "00:01:52.700",
    "endTimeStr": "00:01:55.700",
    "text": "Now I've already configured better cap to do that."
  },
  {
    "id": "16",
    "startTime": 115.7,
    "endTime": 122.7,
    "startTimeStr": "00:01:55.700",
    "endTimeStr": "00:02:02.700",
    "text": "So I'm simply just going to run it by giving it my network interface and giving it a script that I'm calling here,"
  },
  {
    "id": "17",
    "startTime": 122.7,
    "endTime": 133.7,
    "startTimeStr": "00:02:02.700",
    "endTimeStr": "00:02:13.700",
    "text": "is proof.cap that will place me in the middle of the connections allowing us allowing better cap to inject the hook code of beef into the browser of the target."
  },
  {
    "id": "18",
    "startTime": 133.7,
    "endTime": 139.7,
    "startTimeStr": "00:02:13.700",
    "endTimeStr": "00:02:19.700",
    "text": "Now I'm going to show you how to do this, how to use better cap and how to write this script yourself as we go through the course."
  },
  {
    "id": "19",
    "startTime": 139.7,
    "endTime": 143.7,
    "startTimeStr": "00:02:19.700",
    "endTimeStr": "00:02:23.700",
    "text": "So this is just a teaser for you to enjoy, do not worry about the technicalities."
  },
  {
    "id": "20",
    "startTime": 143.7,
    "endTime": 151.7,
    "startTimeStr": "00:02:23.700",
    "endTimeStr": "00:02:31.700",
    "text": "So I'm going to simply run it and now better cap is going to intercept all the data that will be sent and received from this computer."
  },
  {
    "id": "21",
    "startTime": 151.7,
    "endTime": 156.7,
    "startTimeStr": "00:02:31.700",
    "endTimeStr": "00:02:36.700",
    "text": "And the last step, I'm going to run a caplet that is called HSTS hijack caplet."
  },
  {
    "id": "22",
    "startTime": 156.7,
    "endTime": 164.7,
    "startTimeStr": "00:02:36.700",
    "endTimeStr": "00:02:44.700",
    "text": "This script will allow us to downgrade connections and inject beef's code into the browser."
  },
  {
    "id": "23",
    "startTime": 164.7,
    "endTime": 168.7,
    "startTimeStr": "00:02:44.700",
    "endTimeStr": "00:02:48.700",
    "text": "Again, I'm going to show you how to write that script and use it later on in the course."
  },
  {
    "id": "24",
    "startTime": 168.7,
    "endTime": 170.7,
    "startTimeStr": "00:02:48.700",
    "endTimeStr": "00:02:50.700",
    "text": "So just watch it and enjoy."
  },
  {
    "id": "25",
    "startTime": 170.7,
    "endTime": 172.7,
    "startTimeStr": "00:02:50.700",
    "endTimeStr": "00:02:52.700",
    "text": "So I'm simply going to hit enter to run that."
  },
  {
    "id": "26",
    "startTime": 172.7,
    "endTime": 177.7,
    "startTimeStr": "00:02:52.700",
    "endTimeStr": "00:02:57.700",
    "text": "And as you can see, we get no errors, meaning that everything is running successfully."
  },
  {
    "id": "27",
    "startTime": 177.7,
    "endTime": 184.7,
    "startTimeStr": "00:02:57.700",
    "endTimeStr": "00:03:04.700",
    "text": "And I'm also in here, if you look at the top part of my terminal window, I'm actually listening for incoming connections."
  },
  {
    "id": "28",
    "startTime": 184.7,
    "endTime": 195.7,
    "startTimeStr": "00:03:04.700",
    "endTimeStr": "00:03:15.700",
    "text": "Because eventually the end goal is I want to be able to receive a connection from the target computer from my backdoor so that I can control their computer and do anything I want on it."
  },
  {
    "id": "29",
    "startTime": 195.7,
    "endTime": 203.54,
    "startTimeStr": "00:03:15.700",
    "endTimeStr": "00:03:23.540",
    "text": "So right now I'm listening for incoming connections, so when my attack is successful, I will get a connection in here."
  },
  {
    "id": "30",
    "startTime": 203.54,
    "endTime": 207.54,
    "startTimeStr": "00:03:23.540",
    "endTimeStr": "00:03:27.540",
    "text": "So let's go ahead to the target computer and simply run the browser."
  },
  {
    "id": "31",
    "startTime": 207.54,
    "endTime": 211.54,
    "startTimeStr": "00:03:27.540",
    "endTimeStr": "00:03:31.540",
    "text": "So where assuming that this is the normal target user, they run their browser."
  },
  {
    "id": "32",
    "startTime": 211.54,
    "endTime": 218.54,
    "startTimeStr": "00:03:31.540",
    "endTimeStr": "00:03:38.540",
    "text": "And for example, they go to google.ie in order to just browse the internet or search for something that is interesting to them."
  },
  {
    "id": "33",
    "startTime": 218.54,
    "endTime": 225.63,
    "startTimeStr": "00:03:38.540",
    "endTimeStr": "00:03:45.630",
    "text": "Now when this happens, better cap is going to automatically inject the hook code for beef."
  },
  {
    "id": "34",
    "startTime": 225.63,
    "endTime": 230.63,
    "startTimeStr": "00:03:45.630",
    "endTimeStr": "00:03:50.630",
    "text": "And if we go to beef, you can see that now we have a new online browser."
  },
  {
    "id": "35",
    "startTime": 230.63,
    "endTime": 236.63,
    "startTimeStr": "00:03:50.630",
    "endTimeStr": "00:03:56.630",
    "text": "So right now beef is connected to this browser right here, this browser is hooked to beef."
  },
  {
    "id": "36",
    "startTime": 236.63,
    "endTime": 241.63,
    "startTimeStr": "00:03:56.630",
    "endTimeStr": "00:04:01.630",
    "text": "And therefore we can click on it, get detailed information about it."
  },
  {
    "id": "37",
    "startTime": 241.63,
    "endTime": 250.63,
    "startTimeStr": "00:04:01.630",
    "endTimeStr": "00:04:10.630",
    "text": "And if we click on the commands, we'll be able to run a large number of commands that allow us to do so much on that target."
  },
  {
    "id": "38",
    "startTime": 250.63,
    "endTime": 258.63,
    "startTimeStr": "00:04:10.630",
    "endTimeStr": "00:04:18.630",
    "text": "Now we will go through all of that later on in the course, but the one that I want to show you right now is in the social engineering category."
  },
  {
    "id": "39",
    "startTime": 258.63,
    "endTime": 263.63,
    "startTimeStr": "00:04:18.630",
    "endTimeStr": "00:04:23.630",
    "text": "It basically shows a fake notification bar for Chrome browsers."
  },
  {
    "id": "40",
    "startTime": 263.63,
    "endTime": 271.98,
    "startTimeStr": "00:04:23.630",
    "endTimeStr": "00:04:31.980",
    "text": "So we're going to display a message saying critical update, click here to install."
  },
  {
    "id": "41",
    "startTime": 271.98,
    "endTime": 277.11,
    "startTimeStr": "00:04:31.980",
    "endTimeStr": "00:04:37.110",
    "text": "And then we're going to give a link to my backdoor."
  },
  {
    "id": "42",
    "startTime": 277.11,
    "endTime": 281.11,
    "startTimeStr": "00:04:37.110",
    "endTimeStr": "00:04:41.110",
    "text": "So when the user clicks on that message, they will install a backdoor."
  },
  {
    "id": "43",
    "startTime": 281.11,
    "endTime": 286.11,
    "startTimeStr": "00:04:41.110",
    "endTimeStr": "00:04:46.110",
    "text": "Now I've already created that backdoor and hosted it on the web server of Cali."
  },
  {
    "id": "44",
    "startTime": 286.11,
    "endTime": 291.11,
    "startTimeStr": "00:04:46.110",
    "endTimeStr": "00:04:51.110",
    "text": "I will show you how to use that web server and I'll show you how to create backdoors later on in the course."
  },
  {
    "id": "45",
    "startTime": 291.11,
    "endTime": 297.11,
    "startTimeStr": "00:04:51.110",
    "endTimeStr": "00:04:57.110",
    "text": "So for now, we're just executing and running information that we already know just as a teaser."
  },
  {
    "id": "46",
    "startTime": 297.11,
    "endTime": 301.3,
    "startTimeStr": "00:04:57.110",
    "endTimeStr": "00:05:01.300",
    "text": "So I'm going to hit execute and let's go to the target browser."
  },
  {
    "id": "47",
    "startTime": 301.3,
    "endTime": 304.3,
    "startTimeStr": "00:05:01.300",
    "endTimeStr": "00:05:04.300",
    "text": "And as you can see, we're getting an notification bar in here."
  },
  {
    "id": "48",
    "startTime": 304.3,
    "endTime": 308.3,
    "startTimeStr": "00:05:04.300",
    "endTimeStr": "00:05:08.300",
    "text": "Telling us that there is a critical update, click here to install."
  },
  {
    "id": "49",
    "startTime": 308.3,
    "endTime": 313.3,
    "startTimeStr": "00:05:08.300",
    "endTimeStr": "00:05:13.300",
    "text": "Now you could say that there is an update for Chrome or whatever you can make this message more convincing."
  },
  {
    "id": "50",
    "startTime": 313.3,
    "endTime": 315.3,
    "startTimeStr": "00:05:13.300",
    "endTimeStr": "00:05:15.300",
    "text": "So if you click on install,"
  },
  {
    "id": "51",
    "startTime": 315.3,
    "endTime": 320.34,
    "startTimeStr": "00:05:15.300",
    "endTimeStr": "00:05:20.340",
    "text": "you'll see that the file will get downloaded into my downloads just like any other file."
  },
  {
    "id": "52",
    "startTime": 320.34,
    "endTime": 324.34,
    "startTimeStr": "00:05:20.340",
    "endTimeStr": "00:05:24.340",
    "text": "And if I go to the downloads, let me show you what this file looks like."
  },
  {
    "id": "53",
    "startTime": 324.34,
    "endTime": 330.71,
    "startTimeStr": "00:05:24.340",
    "endTimeStr": "00:05:30.710",
    "text": "You will notice that the file has the right icon for the Chrome installer."
  },
  {
    "id": "54",
    "startTime": 330.71,
    "endTime": 334.71,
    "startTimeStr": "00:05:30.710",
    "endTimeStr": "00:05:34.710",
    "text": "So right here I actually have a clean Chrome installer as you can see I'm naming it clean."
  },
  {
    "id": "55",
    "startTime": 334.71,
    "endTime": 337.71,
    "startTimeStr": "00:05:34.710",
    "endTimeStr": "00:05:37.710",
    "text": "And this is the one that actually contains a backdoor."
  },
  {
    "id": "56",
    "startTime": 337.71,
    "endTime": 343.71,
    "startTimeStr": "00:05:37.710",
    "endTimeStr": "00:05:43.710",
    "text": "So you can see the files look identical, but if I run the updates that we just downloaded,"
  },
  {
    "id": "57",
    "startTime": 345.58,
    "endTime": 349.58,
    "startTimeStr": "00:05:45.580",
    "endTimeStr": "00:05:49.580",
    "text": "you will notice that you get this warning for running an executable."
  },
  {
    "id": "58",
    "startTime": 349.58,
    "endTime": 352.58,
    "startTimeStr": "00:05:49.580",
    "endTimeStr": "00:05:52.580",
    "text": "So we're going to run it from unknown publisher."
  },
  {
    "id": "59",
    "startTime": 352.58,
    "endTime": 356.58,
    "startTimeStr": "00:05:52.580",
    "endTimeStr": "00:05:56.580",
    "text": "And then it's actually going to let you install Chrome as you can see."
  },
  {
    "id": "60",
    "startTime": 356.58,
    "endTime": 358.58,
    "startTimeStr": "00:05:56.580",
    "endTimeStr": "00:05:58.580",
    "text": "So it's Google update setup."
  },
  {
    "id": "61",
    "startTime": 358.58,
    "endTime": 363.15,
    "startTimeStr": "00:05:58.580",
    "endTimeStr": "00:06:03.150",
    "text": "If you say yes, you'll actually get the normal installer for Chrome."
  },
  {
    "id": "62",
    "startTime": 363.15,
    "endTime": 370.15,
    "startTimeStr": "00:06:03.150",
    "endTimeStr": "00:06:10.150",
    "text": "But if we go to the hacker machine in here and look at where I was listening for incoming connections,"
  },
  {
    "id": "63",
    "startTime": 370.15,
    "endTime": 374.15,
    "startTimeStr": "00:06:10.150",
    "endTimeStr": "00:06:14.150",
    "text": "you will notice that I actually got a connection from the target windows machine."
  },
  {
    "id": "64",
    "startTime": 375.15,
    "endTime": 382.15,
    "startTimeStr": "00:06:15.150",
    "endTimeStr": "00:06:22.150",
    "text": "So now I hacked that computer and I can do anything that the normal user can do on their computer."
  },
  {
    "id": "65",
    "startTime": 382.15,
    "endTime": 384.15,
    "startTimeStr": "00:06:22.150",
    "endTimeStr": "00:06:24.150",
    "text": "So I can access their file system."
  },
  {
    "id": "66",
    "startTime": 384.15,
    "endTime": 387.15,
    "startTimeStr": "00:06:24.150",
    "endTimeStr": "00:06:27.150",
    "text": "I can register every key strike they type on their keyboard."
  },
  {
    "id": "67",
    "startTime": 387.15,
    "endTime": 389.15,
    "startTimeStr": "00:06:27.150",
    "endTimeStr": "00:06:29.150",
    "text": "I can listen to their mic."
  },
  {
    "id": "68",
    "startTime": 389.15,
    "endTime": 390.15,
    "startTimeStr": "00:06:29.150",
    "endTimeStr": "00:06:30.150",
    "text": "I can turn on their keyboard."
  },
  {
    "id": "69",
    "startTime": 390.15,
    "endTime": 392.15,
    "startTimeStr": "00:06:30.150",
    "endTimeStr": "00:06:32.150",
    "text": "I can turn on their camera."
  },
  {
    "id": "70",
    "startTime": 392.15,
    "endTime": 395.15,
    "startTimeStr": "00:06:32.150",
    "endTimeStr": "00:06:35.150",
    "text": "I can do anything that they can do on their computer."
  },
  {
    "id": "71",
    "startTime": 395.15,
    "endTime": 399.15,
    "startTimeStr": "00:06:35.150",
    "endTimeStr": "00:06:39.150",
    "text": "And just as a quick example to show you how severe this is,"
  },
  {
    "id": "72",
    "startTime": 399.15,
    "endTime": 405.31,
    "startTimeStr": "00:06:39.150",
    "endTimeStr": "00:06:45.310",
    "text": "you're going to do webcam list to list all of the webcams connected to this computer."
  },
  {
    "id": "73",
    "startTime": 405.31,
    "endTime": 407.31,
    "startTimeStr": "00:06:45.310",
    "endTimeStr": "00:06:47.310",
    "text": "And as you can see, we have only one webcam."
  },
  {
    "id": "74",
    "startTime": 407.31,
    "endTime": 412.31,
    "startTimeStr": "00:06:47.310",
    "endTimeStr": "00:06:52.310",
    "text": "So I'm going to do webcam stream number one, the first camera."
  },
  {
    "id": "75",
    "startTime": 412.31,
    "endTime": 417.31,
    "startTimeStr": "00:06:52.310",
    "endTimeStr": "00:06:57.310",
    "text": "And if I hit enter, we can see a live stream of the target person."
  },
  {
    "id": "76",
    "startTime": 417.31,
    "endTime": 421.31,
    "startTimeStr": "00:06:57.310",
    "endTimeStr": "00:07:01.310",
    "text": "Now this is just one example of what you're going to learn in this course."
  },
  {
    "id": "77",
    "startTime": 421.31,
    "endTime": 424.31,
    "startTimeStr": "00:07:01.310",
    "endTimeStr": "00:07:04.310",
    "text": "And like I said, don't worry about the technical aspects."
  },
  {
    "id": "78",
    "startTime": 424.31,
    "endTime": 427.31,
    "startTimeStr": "00:07:04.310",
    "endTimeStr": "00:07:07.310",
    "text": "I've connected a number of attacks here in order to achieve this."
  },
  {
    "id": "79",
    "startTime": 427.31,
    "endTime": 433.31,
    "startTimeStr": "00:07:07.310",
    "endTimeStr": "00:07:13.310",
    "text": "But we're going to focus and cover every single piece of the puzzle that allowed us to do this."
  },
  {
    "id": "80",
    "startTime": 433.31,
    "endTime": 435.31,
    "startTimeStr": "00:07:13.310",
    "endTimeStr": "00:07:15.310",
    "text": "So don't worry about it at all."
  },
  {
    "id": "81",
    "startTime": 435.31,
    "endTime": 440.31,
    "startTimeStr": "00:07:15.310",
    "endTimeStr": "00:07:20.310",
    "text": "This is just a teaser to show you what you're going to be able to do by the end of the course."
  }
];
export const LECTURE_VTT = "WEBVTT\r\n\r\n1\r\n00:00:00.000 --> 00:00:09.000\r\nNow before we dive into the course content, I'd like to give you a teaser or a taste of what you'll be able to do by the end of the course.\r\n\r\n2\r\n00:00:09.000 --> 00:00:17.000\r\nSo this is going to be one example that's based on one topic that's covered in one subsection of the course.\r\n\r\n3\r\n00:00:17.000 --> 00:00:27.130\r\nNow because this is a teaser lecture, I'm not going to explain the technical aspect of how am I doing this because I'm going to teach you how to do this as you go through the course.\r\n\r\n4\r\n00:00:27.130 --> 00:00:38.130\r\nFor now, just sit back and enjoy this lecture and after this lecture, we're going to dive into the course content where you learn how to do things like this and much much more.\r\n\r\n5\r\n00:00:38.130 --> 00:00:44.130\r\nSo in this example, we're going to be hacking this Windows 11 computer from this hacking machine.\r\n\r\n6\r\n00:00:44.130 --> 00:00:52.350\r\nIn the first section of the course, I'm going to show you how to set up your hacking lab, including this hacking machine and the target Windows machine.\r\n\r\n7\r\n00:00:52.350 --> 00:00:58.350\r\nBut for now, what I want to do is I want to hack this computer from this hacking machine.\r\n\r\n8\r\n00:00:58.350 --> 00:01:06.670\r\nNow the attack that I'm going to show you right now and everything that I show you throughout the course works on Windows 11 and Windows 10 and previous versions.\r\n\r\n9\r\n00:01:06.670 --> 00:01:15.700\r\nBut for now, I'm using Windows 11 because it's the latest and the way that I'm going to hack that computer mainly, I'm going to be using a framework called beef.\r\n\r\n10\r\n00:01:16.700 --> 00:01:23.700\r\nBeef is a browser exploitation framework that allows us to run a number of attacks against a target browser.\r\n\r\n11\r\n00:01:23.700 --> 00:01:30.700\r\nNow for us to be able to use beef, we have to inject beef's code into the target browser.\r\n\r\n12\r\n00:01:30.700 --> 00:01:38.700\r\nSo we have to actually inject beef's code into the browser of the target computer, which happens to be Chrome in this example.\r\n\r\n13\r\n00:01:38.700 --> 00:01:47.700\r\nWe're going to use another program called better cap in order to inject beef's hook code automatically into the target browser.\r\n\r\n14\r\n00:01:47.700 --> 00:01:52.700\r\nSo the target user will not even know that they clicked or did something suspicious.\r\n\r\n15\r\n00:01:52.700 --> 00:01:55.700\r\nNow I've already configured better cap to do that.\r\n\r\n16\r\n00:01:55.700 --> 00:02:02.700\r\nSo I'm simply just going to run it by giving it my network interface and giving it a script that I'm calling here,\r\n\r\n17\r\n00:02:02.700 --> 00:02:13.700\r\nis proof.cap that will place me in the middle of the connections allowing us allowing better cap to inject the hook code of beef into the browser of the target.\r\n\r\n18\r\n00:02:13.700 --> 00:02:19.700\r\nNow I'm going to show you how to do this, how to use better cap and how to write this script yourself as we go through the course.\r\n\r\n19\r\n00:02:19.700 --> 00:02:23.700\r\nSo this is just a teaser for you to enjoy, do not worry about the technicalities.\r\n\r\n20\r\n00:02:23.700 --> 00:02:31.700\r\nSo I'm going to simply run it and now better cap is going to intercept all the data that will be sent and received from this computer.\r\n\r\n21\r\n00:02:31.700 --> 00:02:36.700\r\nAnd the last step, I'm going to run a caplet that is called HSTS hijack caplet.\r\n\r\n22\r\n00:02:36.700 --> 00:02:44.700\r\nThis script will allow us to downgrade connections and inject beef's code into the browser.\r\n\r\n23\r\n00:02:44.700 --> 00:02:48.700\r\nAgain, I'm going to show you how to write that script and use it later on in the course.\r\n\r\n24\r\n00:02:48.700 --> 00:02:50.700\r\nSo just watch it and enjoy.\r\n\r\n25\r\n00:02:50.700 --> 00:02:52.700\r\nSo I'm simply going to hit enter to run that.\r\n\r\n26\r\n00:02:52.700 --> 00:02:57.700\r\nAnd as you can see, we get no errors, meaning that everything is running successfully.\r\n\r\n27\r\n00:02:57.700 --> 00:03:04.700\r\nAnd I'm also in here, if you look at the top part of my terminal window, I'm actually listening for incoming connections.\r\n\r\n28\r\n00:03:04.700 --> 00:03:15.700\r\nBecause eventually the end goal is I want to be able to receive a connection from the target computer from my backdoor so that I can control their computer and do anything I want on it.\r\n\r\n29\r\n00:03:15.700 --> 00:03:23.540\r\nSo right now I'm listening for incoming connections, so when my attack is successful, I will get a connection in here.\r\n\r\n30\r\n00:03:23.540 --> 00:03:27.540\r\nSo let's go ahead to the target computer and simply run the browser.\r\n\r\n31\r\n00:03:27.540 --> 00:03:31.540\r\nSo where assuming that this is the normal target user, they run their browser.\r\n\r\n32\r\n00:03:31.540 --> 00:03:38.540\r\nAnd for example, they go to google.ie in order to just browse the internet or search for something that is interesting to them.\r\n\r\n33\r\n00:03:38.540 --> 00:03:45.630\r\nNow when this happens, better cap is going to automatically inject the hook code for beef.\r\n\r\n34\r\n00:03:45.630 --> 00:03:50.630\r\nAnd if we go to beef, you can see that now we have a new online browser.\r\n\r\n35\r\n00:03:50.630 --> 00:03:56.630\r\nSo right now beef is connected to this browser right here, this browser is hooked to beef.\r\n\r\n36\r\n00:03:56.630 --> 00:04:01.630\r\nAnd therefore we can click on it, get detailed information about it.\r\n\r\n37\r\n00:04:01.630 --> 00:04:10.630\r\nAnd if we click on the commands, we'll be able to run a large number of commands that allow us to do so much on that target.\r\n\r\n38\r\n00:04:10.630 --> 00:04:18.630\r\nNow we will go through all of that later on in the course, but the one that I want to show you right now is in the social engineering category.\r\n\r\n39\r\n00:04:18.630 --> 00:04:23.630\r\nIt basically shows a fake notification bar for Chrome browsers.\r\n\r\n40\r\n00:04:23.630 --> 00:04:31.980\r\nSo we're going to display a message saying critical update, click here to install.\r\n\r\n41\r\n00:04:31.980 --> 00:04:37.110\r\nAnd then we're going to give a link to my backdoor.\r\n\r\n42\r\n00:04:37.110 --> 00:04:41.110\r\nSo when the user clicks on that message, they will install a backdoor.\r\n\r\n43\r\n00:04:41.110 --> 00:04:46.110\r\nNow I've already created that backdoor and hosted it on the web server of Cali.\r\n\r\n44\r\n00:04:46.110 --> 00:04:51.110\r\nI will show you how to use that web server and I'll show you how to create backdoors later on in the course.\r\n\r\n45\r\n00:04:51.110 --> 00:04:57.110\r\nSo for now, we're just executing and running information that we already know just as a teaser.\r\n\r\n46\r\n00:04:57.110 --> 00:05:01.300\r\nSo I'm going to hit execute and let's go to the target browser.\r\n\r\n47\r\n00:05:01.300 --> 00:05:04.300\r\nAnd as you can see, we're getting an notification bar in here.\r\n\r\n48\r\n00:05:04.300 --> 00:05:08.300\r\nTelling us that there is a critical update, click here to install.\r\n\r\n49\r\n00:05:08.300 --> 00:05:13.300\r\nNow you could say that there is an update for Chrome or whatever you can make this message more convincing.\r\n\r\n50\r\n00:05:13.300 --> 00:05:15.300\r\nSo if you click on install,\r\n\r\n51\r\n00:05:15.300 --> 00:05:20.340\r\nyou'll see that the file will get downloaded into my downloads just like any other file.\r\n\r\n52\r\n00:05:20.340 --> 00:05:24.340\r\nAnd if I go to the downloads, let me show you what this file looks like.\r\n\r\n53\r\n00:05:24.340 --> 00:05:30.710\r\nYou will notice that the file has the right icon for the Chrome installer.\r\n\r\n54\r\n00:05:30.710 --> 00:05:34.710\r\nSo right here I actually have a clean Chrome installer as you can see I'm naming it clean.\r\n\r\n55\r\n00:05:34.710 --> 00:05:37.710\r\nAnd this is the one that actually contains a backdoor.\r\n\r\n56\r\n00:05:37.710 --> 00:05:43.710\r\nSo you can see the files look identical, but if I run the updates that we just downloaded,\r\n\r\n57\r\n00:05:45.580 --> 00:05:49.580\r\nyou will notice that you get this warning for running an executable.\r\n\r\n58\r\n00:05:49.580 --> 00:05:52.580\r\nSo we're going to run it from unknown publisher.\r\n\r\n59\r\n00:05:52.580 --> 00:05:56.580\r\nAnd then it's actually going to let you install Chrome as you can see.\r\n\r\n60\r\n00:05:56.580 --> 00:05:58.580\r\nSo it's Google update setup.\r\n\r\n61\r\n00:05:58.580 --> 00:06:03.150\r\nIf you say yes, you'll actually get the normal installer for Chrome.\r\n\r\n62\r\n00:06:03.150 --> 00:06:10.150\r\nBut if we go to the hacker machine in here and look at where I was listening for incoming connections,\r\n\r\n63\r\n00:06:10.150 --> 00:06:14.150\r\nyou will notice that I actually got a connection from the target windows machine.\r\n\r\n64\r\n00:06:15.150 --> 00:06:22.150\r\nSo now I hacked that computer and I can do anything that the normal user can do on their computer.\r\n\r\n65\r\n00:06:22.150 --> 00:06:24.150\r\nSo I can access their file system.\r\n\r\n66\r\n00:06:24.150 --> 00:06:27.150\r\nI can register every key strike they type on their keyboard.\r\n\r\n67\r\n00:06:27.150 --> 00:06:29.150\r\nI can listen to their mic.\r\n\r\n68\r\n00:06:29.150 --> 00:06:30.150\r\nI can turn on their keyboard.\r\n\r\n69\r\n00:06:30.150 --> 00:06:32.150\r\nI can turn on their camera.\r\n\r\n70\r\n00:06:32.150 --> 00:06:35.150\r\nI can do anything that they can do on their computer.\r\n\r\n71\r\n00:06:35.150 --> 00:06:39.150\r\nAnd just as a quick example to show you how severe this is,\r\n\r\n72\r\n00:06:39.150 --> 00:06:45.310\r\nyou're going to do webcam list to list all of the webcams connected to this computer.\r\n\r\n73\r\n00:06:45.310 --> 00:06:47.310\r\nAnd as you can see, we have only one webcam.\r\n\r\n74\r\n00:06:47.310 --> 00:06:52.310\r\nSo I'm going to do webcam stream number one, the first camera.\r\n\r\n75\r\n00:06:52.310 --> 00:06:57.310\r\nAnd if I hit enter, we can see a live stream of the target person.\r\n\r\n76\r\n00:06:57.310 --> 00:07:01.310\r\nNow this is just one example of what you're going to learn in this course.\r\n\r\n77\r\n00:07:01.310 --> 00:07:04.310\r\nAnd like I said, don't worry about the technical aspects.\r\n\r\n78\r\n00:07:04.310 --> 00:07:07.310\r\nI've connected a number of attacks here in order to achieve this.\r\n\r\n79\r\n00:07:07.310 --> 00:07:13.310\r\nBut we're going to focus and cover every single piece of the puzzle that allowed us to do this.\r\n\r\n80\r\n00:07:13.310 --> 00:07:15.310\r\nSo don't worry about it at all.\r\n\r\n81\r\n00:07:15.310 --> 00:07:20.310\r\nThis is just a teaser to show you what you're going to be able to do by the end of the course.\r\n";
export const LECTURE_SRT = "1\r\n00:00:00,000 --> 00:00:09,000\r\nNow before we dive into the course content, I'd like to give you a teaser or a taste of what you'll be able to do by the end of the course.\r\n\r\n2\r\n00:00:09,000 --> 00:00:17,000\r\nSo this is going to be one example that's based on one topic that's covered in one subsection of the course.\r\n\r\n3\r\n00:00:17,000 --> 00:00:27,130\r\nNow because this is a teaser lecture, I'm not going to explain the technical aspect of how am I doing this because I'm going to teach you how to do this as you go through the course.\r\n\r\n4\r\n00:00:27,130 --> 00:00:38,130\r\nFor now, just sit back and enjoy this lecture and after this lecture, we're going to dive into the course content where you learn how to do things like this and much much more.\r\n\r\n5\r\n00:00:38,130 --> 00:00:44,130\r\nSo in this example, we're going to be hacking this Windows 11 computer from this hacking machine.\r\n\r\n6\r\n00:00:44,130 --> 00:00:52,350\r\nIn the first section of the course, I'm going to show you how to set up your hacking lab, including this hacking machine and the target Windows machine.\r\n\r\n7\r\n00:00:52,350 --> 00:00:58,350\r\nBut for now, what I want to do is I want to hack this computer from this hacking machine.\r\n\r\n8\r\n00:00:58,350 --> 00:01:06,670\r\nNow the attack that I'm going to show you right now and everything that I show you throughout the course works on Windows 11 and Windows 10 and previous versions.\r\n\r\n9\r\n00:01:06,670 --> 00:01:15,700\r\nBut for now, I'm using Windows 11 because it's the latest and the way that I'm going to hack that computer mainly, I'm going to be using a framework called beef.\r\n\r\n10\r\n00:01:16,700 --> 00:01:23,700\r\nBeef is a browser exploitation framework that allows us to run a number of attacks against a target browser.\r\n\r\n11\r\n00:01:23,700 --> 00:01:30,700\r\nNow for us to be able to use beef, we have to inject beef's code into the target browser.\r\n\r\n12\r\n00:01:30,700 --> 00:01:38,700\r\nSo we have to actually inject beef's code into the browser of the target computer, which happens to be Chrome in this example.\r\n\r\n13\r\n00:01:38,700 --> 00:01:47,700\r\nWe're going to use another program called better cap in order to inject beef's hook code automatically into the target browser.\r\n\r\n14\r\n00:01:47,700 --> 00:01:52,700\r\nSo the target user will not even know that they clicked or did something suspicious.\r\n\r\n15\r\n00:01:52,700 --> 00:01:55,700\r\nNow I've already configured better cap to do that.\r\n\r\n16\r\n00:01:55,700 --> 00:02:02,700\r\nSo I'm simply just going to run it by giving it my network interface and giving it a script that I'm calling here,\r\n\r\n17\r\n00:02:02,700 --> 00:02:13,700\r\nis proof.cap that will place me in the middle of the connections allowing us allowing better cap to inject the hook code of beef into the browser of the target.\r\n\r\n18\r\n00:02:13,700 --> 00:02:19,700\r\nNow I'm going to show you how to do this, how to use better cap and how to write this script yourself as we go through the course.\r\n\r\n19\r\n00:02:19,700 --> 00:02:23,700\r\nSo this is just a teaser for you to enjoy, do not worry about the technicalities.\r\n\r\n20\r\n00:02:23,700 --> 00:02:31,700\r\nSo I'm going to simply run it and now better cap is going to intercept all the data that will be sent and received from this computer.\r\n\r\n21\r\n00:02:31,700 --> 00:02:36,700\r\nAnd the last step, I'm going to run a caplet that is called HSTS hijack caplet.\r\n\r\n22\r\n00:02:36,700 --> 00:02:44,700\r\nThis script will allow us to downgrade connections and inject beef's code into the browser.\r\n\r\n23\r\n00:02:44,700 --> 00:02:48,700\r\nAgain, I'm going to show you how to write that script and use it later on in the course.\r\n\r\n24\r\n00:02:48,700 --> 00:02:50,700\r\nSo just watch it and enjoy.\r\n\r\n25\r\n00:02:50,700 --> 00:02:52,700\r\nSo I'm simply going to hit enter to run that.\r\n\r\n26\r\n00:02:52,700 --> 00:02:57,700\r\nAnd as you can see, we get no errors, meaning that everything is running successfully.\r\n\r\n27\r\n00:02:57,700 --> 00:03:04,700\r\nAnd I'm also in here, if you look at the top part of my terminal window, I'm actually listening for incoming connections.\r\n\r\n28\r\n00:03:04,700 --> 00:03:15,700\r\nBecause eventually the end goal is I want to be able to receive a connection from the target computer from my backdoor so that I can control their computer and do anything I want on it.\r\n\r\n29\r\n00:03:15,700 --> 00:03:23,540\r\nSo right now I'm listening for incoming connections, so when my attack is successful, I will get a connection in here.\r\n\r\n30\r\n00:03:23,540 --> 00:03:27,540\r\nSo let's go ahead to the target computer and simply run the browser.\r\n\r\n31\r\n00:03:27,540 --> 00:03:31,540\r\nSo where assuming that this is the normal target user, they run their browser.\r\n\r\n32\r\n00:03:31,540 --> 00:03:38,540\r\nAnd for example, they go to google.ie in order to just browse the internet or search for something that is interesting to them.\r\n\r\n33\r\n00:03:38,540 --> 00:03:45,630\r\nNow when this happens, better cap is going to automatically inject the hook code for beef.\r\n\r\n34\r\n00:03:45,630 --> 00:03:50,630\r\nAnd if we go to beef, you can see that now we have a new online browser.\r\n\r\n35\r\n00:03:50,630 --> 00:03:56,630\r\nSo right now beef is connected to this browser right here, this browser is hooked to beef.\r\n\r\n36\r\n00:03:56,630 --> 00:04:01,630\r\nAnd therefore we can click on it, get detailed information about it.\r\n\r\n37\r\n00:04:01,630 --> 00:04:10,630\r\nAnd if we click on the commands, we'll be able to run a large number of commands that allow us to do so much on that target.\r\n\r\n38\r\n00:04:10,630 --> 00:04:18,630\r\nNow we will go through all of that later on in the course, but the one that I want to show you right now is in the social engineering category.\r\n\r\n39\r\n00:04:18,630 --> 00:04:23,630\r\nIt basically shows a fake notification bar for Chrome browsers.\r\n\r\n40\r\n00:04:23,630 --> 00:04:31,980\r\nSo we're going to display a message saying critical update, click here to install.\r\n\r\n41\r\n00:04:31,980 --> 00:04:37,110\r\nAnd then we're going to give a link to my backdoor.\r\n\r\n42\r\n00:04:37,110 --> 00:04:41,110\r\nSo when the user clicks on that message, they will install a backdoor.\r\n\r\n43\r\n00:04:41,110 --> 00:04:46,110\r\nNow I've already created that backdoor and hosted it on the web server of Cali.\r\n\r\n44\r\n00:04:46,110 --> 00:04:51,110\r\nI will show you how to use that web server and I'll show you how to create backdoors later on in the course.\r\n\r\n45\r\n00:04:51,110 --> 00:04:57,110\r\nSo for now, we're just executing and running information that we already know just as a teaser.\r\n\r\n46\r\n00:04:57,110 --> 00:05:01,300\r\nSo I'm going to hit execute and let's go to the target browser.\r\n\r\n47\r\n00:05:01,300 --> 00:05:04,300\r\nAnd as you can see, we're getting an notification bar in here.\r\n\r\n48\r\n00:05:04,300 --> 00:05:08,300\r\nTelling us that there is a critical update, click here to install.\r\n\r\n49\r\n00:05:08,300 --> 00:05:13,300\r\nNow you could say that there is an update for Chrome or whatever you can make this message more convincing.\r\n\r\n50\r\n00:05:13,300 --> 00:05:15,300\r\nSo if you click on install,\r\n\r\n51\r\n00:05:15,300 --> 00:05:20,340\r\nyou'll see that the file will get downloaded into my downloads just like any other file.\r\n\r\n52\r\n00:05:20,340 --> 00:05:24,340\r\nAnd if I go to the downloads, let me show you what this file looks like.\r\n\r\n53\r\n00:05:24,340 --> 00:05:30,710\r\nYou will notice that the file has the right icon for the Chrome installer.\r\n\r\n54\r\n00:05:30,710 --> 00:05:34,710\r\nSo right here I actually have a clean Chrome installer as you can see I'm naming it clean.\r\n\r\n55\r\n00:05:34,710 --> 00:05:37,710\r\nAnd this is the one that actually contains a backdoor.\r\n\r\n56\r\n00:05:37,710 --> 00:05:43,710\r\nSo you can see the files look identical, but if I run the updates that we just downloaded,\r\n\r\n57\r\n00:05:45,580 --> 00:05:49,580\r\nyou will notice that you get this warning for running an executable.\r\n\r\n58\r\n00:05:49,580 --> 00:05:52,580\r\nSo we're going to run it from unknown publisher.\r\n\r\n59\r\n00:05:52,580 --> 00:05:56,580\r\nAnd then it's actually going to let you install Chrome as you can see.\r\n\r\n60\r\n00:05:56,580 --> 00:05:58,580\r\nSo it's Google update setup.\r\n\r\n61\r\n00:05:58,580 --> 00:06:03,150\r\nIf you say yes, you'll actually get the normal installer for Chrome.\r\n\r\n62\r\n00:06:03,150 --> 00:06:10,150\r\nBut if we go to the hacker machine in here and look at where I was listening for incoming connections,\r\n\r\n63\r\n00:06:10,150 --> 00:06:14,150\r\nyou will notice that I actually got a connection from the target windows machine.\r\n\r\n64\r\n00:06:15,150 --> 00:06:22,150\r\nSo now I hacked that computer and I can do anything that the normal user can do on their computer.\r\n\r\n65\r\n00:06:22,150 --> 00:06:24,150\r\nSo I can access their file system.\r\n\r\n66\r\n00:06:24,150 --> 00:06:27,150\r\nI can register every key strike they type on their keyboard.\r\n\r\n67\r\n00:06:27,150 --> 00:06:29,150\r\nI can listen to their mic.\r\n\r\n68\r\n00:06:29,150 --> 00:06:30,150\r\nI can turn on their keyboard.\r\n\r\n69\r\n00:06:30,150 --> 00:06:32,150\r\nI can turn on their camera.\r\n\r\n70\r\n00:06:32,150 --> 00:06:35,150\r\nI can do anything that they can do on their computer.\r\n\r\n71\r\n00:06:35,150 --> 00:06:39,150\r\nAnd just as a quick example to show you how severe this is,\r\n\r\n72\r\n00:06:39,150 --> 00:06:45,310\r\nyou're going to do webcam list to list all of the webcams connected to this computer.\r\n\r\n73\r\n00:06:45,310 --> 00:06:47,310\r\nAnd as you can see, we have only one webcam.\r\n\r\n74\r\n00:06:47,310 --> 00:06:52,310\r\nSo I'm going to do webcam stream number one, the first camera.\r\n\r\n75\r\n00:06:52,310 --> 00:06:57,310\r\nAnd if I hit enter, we can see a live stream of the target person.\r\n\r\n76\r\n00:06:57,310 --> 00:07:01,310\r\nNow this is just one example of what you're going to learn in this course.\r\n\r\n77\r\n00:07:01,310 --> 00:07:04,310\r\nAnd like I said, don't worry about the technical aspects.\r\n\r\n78\r\n00:07:04,310 --> 00:07:07,310\r\nI've connected a number of attacks here in order to achieve this.\r\n\r\n79\r\n00:07:07,310 --> 00:07:13,310\r\nBut we're going to focus and cover every single piece of the puzzle that allowed us to do this.\r\n\r\n80\r\n00:07:13,310 --> 00:07:15,310\r\nSo don't worry about it at all.\r\n\r\n81\r\n00:07:15,310 --> 00:07:20,310\r\nThis is just a teaser to show you what you're going to be able to do by the end of the course.\r\n";
